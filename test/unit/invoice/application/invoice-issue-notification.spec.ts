import { InvoiceNotificationCodeConstant } from 'modules/invoice/domain/constants/invoice-notification-code.constant';
import { ContractMember } from 'modules/contract/domain/entities/contract-member.entity';
import { ContractMemberRepository } from 'modules/contract/domain/repositories/contract-member.repository';
import { InvoiceIssueItemService } from 'modules/invoice/application/services/invoice-issue-item.service';
import { InvoiceIssueCommandHandler } from 'modules/invoice/application/commands/invoice-issue/invoice-issue.command.handler';
import { InvoiceIssueCommand } from 'modules/invoice/application/commands/invoice-issue/invoice-issue.command';
import {
  InvoiceIdempotencyRepository,
  InvoiceIdempotencyRecord,
} from 'modules/invoice/application/ports/invoice-idempotency.repository';
import { ContractRepository } from 'modules/contract/domain/repositories/contract.repository';
import { InvoicePersistenceService } from 'modules/invoice/application/services/invoice-persistence.service';
import { InvoiceEntity } from 'modules/invoice/domain/entities/invoice.entity';
import { InvoiceStatus } from 'modules/invoice/domain/enums/invoice-status.enum';
import { InvoiceRepository } from 'modules/invoice/domain/repositories/invoice.repository';
import { OutboxMessage } from 'modules/outbox/domain/entities/outbox-message.entity';
import { OutboxRepository } from 'modules/outbox/domain/repositories/outbox.repository';
import { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';

const issuedAt = new Date('2026-11-15T10:00:00.000Z');

function pendingInvoice(rentAmount = '100'): InvoiceEntity {
  return InvoiceEntity.reconstitute({
    id: generateUuid(),
    contractId: generateUuid(),
    code: 'INV-202611-A1B2',
    period: '2026-11',
    rentUnitPrice: null,
    rentProrateRatio: null,
    rentAmount,
    breakdown: [],
    otherFees: [],
    totalAmount: rentAmount,
    status: InvoiceStatus.PENDING,
    paidAt: null,
    paidBy: null,
    issuedAt: null,
    issuedTenantIds: null,
    voidedInvoiceId: null,
    voidReason: null,
    note: null,
    createdAt: issuedAt,
    updatedAt: issuedAt,
    isDeleted: false,
  });
}

function member(
  tenantId: Uuid | null,
  joinedAt: string,
  leftAt: string | null = null,
): ContractMember {
  return {
    tenantId,
    joinedAt: new Date(`${joinedAt}T00:00:00.000Z`),
    isActive: () => leftAt === null || leftAt > '2026-11-15',
  } as ContractMember;
}

function setup(
  membersAtIssue: ContractMember[],
  rentAmount = '100',
  landlordId = generateUuid(),
) {
  const invoice = pendingInvoice(rentAmount);
  const context: TransactionContext = { kind: 'transaction' };
  const invoices = {
    findById: jest.fn(async () => invoice),
    findByIdForUpdate: jest.fn(async () => invoice),
    save: jest.fn(async () => undefined),
  } as unknown as InvoiceRepository;
  const outbox = {
    append: jest.fn(async () => undefined),
  } as unknown as OutboxRepository;
  const members = {
    findActiveByContractAt: jest.fn(async () => membersAtIssue),
  } as unknown as ContractMemberRepository;
  const unitOfWork = {
    run: jest.fn(async <T>(work: (ctx: TransactionContext) => Promise<T>) =>
      work(context),
    ),
  } as unknown as IUnitOfWork;
  const contracts = {
    findByIdForUpdate: jest.fn(async () => ({ landlordId })),
  } as unknown as ContractRepository;
  const persistence = new InvoicePersistenceService(invoices, outbox);
  const service = new InvoiceIssueItemService(
    invoices,
    unitOfWork,
    persistence,
    contracts,
    members,
  );
  return {
    invoice,
    landlordId,
    context,
    invoices,
    outbox,
    members,
    contracts,
    service,
  };
}

describe('InvoiceIssueItemService notification', () => {
  beforeEach(() => jest.useFakeTimers().setSystemTime(issuedAt));
  afterEach(() => jest.useRealTimers());

  it('INV-08: rejects zero total before reading recipients, persisting or notifying', async () => {
    const state = setup([member(generateUuid(), '2026-11-01')], '0');
    await expect(
      state.service.issue(state.invoice.id, state.landlordId),
    ).resolves.toEqual({
      invoiceId: state.invoice.id,
      code: 'INVOICE_TOTAL_ZERO',
    });
    expect(state.invoice.status).toBe(InvoiceStatus.PENDING);
    expect(state.invoice.totalAmount).toBe('0');
    expect(state.invoice.issuedAt).toBeNull();
    expect(state.invoice.issuedTenantIds).toBeNull();
    expect(state.members.findActiveByContractAt).not.toHaveBeenCalled();
    expect(state.invoices.save).not.toHaveBeenCalled();
    expect(state.outbox.append).not.toHaveBeenCalled();
  });

  it('INV-09: issues two positive invoices, keeps zero pending and replays the mixed result', async () => {
    const landlordId = generateUuid();
    const states = ['0', '1850000', '1'].map((amount) =>
      setup([], amount, landlordId),
    );
    const context: TransactionContext = { kind: 'transaction' };
    const unitOfWork = {
      run: async <T>(work: (ctx: TransactionContext) => Promise<T>) =>
        work(context),
    } as IUnitOfWork;
    let saved: InvoiceIdempotencyRecord | null = null;
    const keys: InvoiceIdempotencyRepository = {
      lock: jest.fn(async () => undefined),
      find: jest.fn(async () => saved),
      save: jest.fn(
        async (_userId, _operation, _key, requestHash, responseBody) => {
          saved = { requestHash, responseBody };
        },
      ),
    };
    const items = {
      issue: jest.fn(async (id: Uuid, owner: Uuid) => {
        const state = states.find((state) => state.invoice.id === id)!;
        return state.service.issue(id, owner);
      }),
    } as unknown as InvoiceIssueItemService;
    const handler = new InvoiceIssueCommandHandler(keys, unitOfWork, items);
    const command = new InvoiceIssueCommand(
      landlordId,
      generateUuid(),
      states.map((state) => state.invoice.id),
    );
    const result = await handler.execute(command);
    expect(result.requested).toBe(3);
    expect(result.failed).toEqual([
      { invoiceId: states[0].invoice.id, code: 'INVOICE_TOTAL_ZERO' },
    ]);
    expect(result.succeeded.map((item) => item.id)).toEqual(
      states.slice(1).map((state) => state.invoice.id),
    );
    expect(states.map((state) => state.invoice.status)).toEqual([
      'pending',
      'issued',
      'issued',
    ]);
    expect(states[0].invoices.save).not.toHaveBeenCalled();
    expect(states[0].outbox.append).not.toHaveBeenCalled();
    for (const state of states.slice(1)) {
      expect(state.invoices.save).toHaveBeenCalledTimes(1);
      expect(state.outbox.append).toHaveBeenCalledTimes(1);
    }
    await expect(handler.execute(command)).resolves.toEqual(result);
    expect(items.issue).toHaveBeenCalledTimes(3);
    expect(keys.save).toHaveBeenCalledTimes(1);
  });

  it('appends one notification request for distinct linked members present on issue day', async () => {
    const tenantId = generateUuid();
    const secondTenantId = generateUuid();
    const state = setup([
      member(tenantId, '2026-11-01'),
      member(tenantId, '2026-11-01'),
      member(secondTenantId, '2026-11-15', '2026-11-16'),
      member(null, '2026-11-01'),
      member(generateUuid(), '2026-11-16'),
      member(generateUuid(), '2026-11-01', '2026-11-15'),
    ]);

    await state.service.issue(state.invoice.id, state.landlordId);

    expect(state.members.findActiveByContractAt).toHaveBeenCalledWith(
      state.invoice.contractId,
      issuedAt,
      state.context,
    );
    expect(state.invoice.issuedTenantIds).toEqual([tenantId, secondTenantId]);
    expect(state.invoices.save).toHaveBeenCalledWith(
      state.invoice,
      state.context,
    );
    const [messages, context] = (state.outbox.append as jest.Mock).mock
      .calls[0] as [OutboxMessage[], TransactionContext];
    expect(context).toBe(state.context);
    expect(messages.map((message) => message.eventType)).toEqual([
      'invoice.issued',
      'notification.requested',
    ]);
    expect(messages[1].payload).toEqual({
      sourceService: 'tenancy-service',
      recipientUserIds: [tenantId, secondTenantId],
      notification: {
        type: 'invoice',
        title: InvoiceNotificationCodeConstant.INVOICE_ISSUED_TITLE,
        body: InvoiceNotificationCodeConstant.INVOICE_ISSUED_BODY,
        deepLink: `/invoices/${state.invoice.id}`,
        data: {
          messageKey: 'invoice.issued',
          invoiceId: state.invoice.id,
          contractId: state.invoice.contractId,
          period: '2026-11',
        },
      },
    });
  });

  it('does not append duplicate events when issuance is replayed', async () => {
    const state = setup([member(generateUuid(), '2026-11-01')]);
    await state.service.issue(state.invoice.id, state.landlordId);
    await expect(
      state.service.issue(state.invoice.id, state.landlordId),
    ).resolves.toEqual({
      invoiceId: state.invoice.id,
      code: 'INVOICE_NOT_PENDING',
    });
    expect(state.invoices.save).toHaveBeenCalledTimes(1);
    expect(state.outbox.append).toHaveBeenCalledTimes(1);
  });

  it('propagates outbox failure through the issuance transaction', async () => {
    const state = setup([member(generateUuid(), '2026-11-01')]);
    const failure = new Error('outbox unavailable');
    (state.outbox.append as jest.Mock).mockRejectedValueOnce(failure);
    await expect(
      state.service.issue(state.invoice.id, state.landlordId),
    ).rejects.toBe(failure);
    expect(state.invoices.save).toHaveBeenCalledWith(
      state.invoice,
      state.context,
    );
    expect(state.outbox.append).toHaveBeenCalledWith(
      expect.anything(),
      state.context,
    );
  });

  it('issues without a notification request when no linked member is eligible', async () => {
    const state = setup([
      member(null, '2026-11-01'),
      member(generateUuid(), '2026-11-16'),
    ]);

    await state.service.issue(state.invoice.id, state.landlordId);

    const [messages] = (state.outbox.append as jest.Mock).mock.calls[0] as [
      OutboxMessage[],
    ];
    expect(messages.map((message) => message.eventType)).toEqual([
      'invoice.issued',
    ]);
    expect(state.invoice.status).toBe(InvoiceStatus.ISSUED);
  });
  it('locks the contract before invoice and reads members only after both locks, excluding landlord', async () => {
    const state = setup([]);
    (state.members.findActiveByContractAt as jest.Mock).mockResolvedValue([
      member(state.landlordId, '2026-11-01'),
    ]);
    await state.service.issue(state.invoice.id, state.landlordId);
    expect(state.contracts.findByIdForUpdate).toHaveBeenCalledWith(
      state.invoice.contractId,
      state.context,
    );
    const order = (mock: unknown) =>
      (mock as jest.Mock).mock.invocationCallOrder[0];
    expect(order(state.contracts.findByIdForUpdate)).toBeLessThan(
      order(state.invoices.findByIdForUpdate),
    );
    expect(order(state.invoices.findByIdForUpdate)).toBeLessThan(
      order(state.members.findActiveByContractAt),
    );
    expect(state.invoice.issuedTenantIds).toEqual([]);
  });
});
