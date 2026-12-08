import { invoiceCancelOperationStub } from '../../../support/invoice-cancel-operation-stub';
import { InvoiceMarkPaidCommand } from 'modules/invoice/application/commands/invoice-mark-paid/invoice-mark-paid.command';
import { InvoiceMarkPaidCommandHandler } from 'modules/invoice/application/commands/invoice-mark-paid/invoice-mark-paid.command.handler';
import { InvoiceCancelService } from 'modules/invoice/application/services/invoice-cancel.service';
import { InvoiceCancelCommandHandler } from 'modules/invoice/application/commands/invoice-cancel/invoice-cancel.command.handler';
import { InvoiceCancelCommand } from 'modules/invoice/application/commands/invoice-cancel/invoice-cancel.command';
import { InvoiceOwnershipService } from 'modules/invoice/application/services/invoice-ownership.service';
import { InvoicePersistenceService } from 'modules/invoice/application/services/invoice-persistence.service';
import { InvoiceEntity } from 'modules/invoice/domain/entities/invoice.entity';
import { InvoiceStatus } from 'modules/invoice/domain/enums/invoice-status.enum';
import { InvoiceRepository } from 'modules/invoice/domain/repositories/invoice.repository';
import { ContractRepository } from 'modules/contract/domain/repositories/contract.repository';
import { ContractMemberRepository } from 'modules/contract/domain/repositories/contract-member.repository';
import { OutboxRepository } from 'modules/outbox/domain/repositories/outbox.repository';
import { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

function setup(status = InvoiceStatus.ISSUED) {
  const landlordId = generateUuid();
  const invoice = InvoiceEntity.create({
    contractId: generateUuid(),
    period: '2026-11',
    calculation: {
      rentUnitPrice: null,
      rentProrateRatio: null,
      rentAmount: '100',
      breakdown: [],
    },
  });
  if (status !== InvoiceStatus.PENDING) invoice.issue(new Date('2026-11-01'));
  if (status === InvoiceStatus.VOID) invoice.void('Incorrect amount');
  if (status === InvoiceStatus.PAID) invoice.markPaid(landlordId);
  invoice.pullDomainEvents();
  const context: TransactionContext = { kind: 'transaction' };
  const invoices = {
    findByIdForUpdate: jest.fn<Promise<InvoiceEntity | null>, unknown[]>(
      async () => invoice,
    ),
    save: jest.fn(async () => undefined),
  };
  const outbox = { append: jest.fn(async () => undefined) };
  const ownership = new InvoiceOwnershipService({
    findById: jest.fn(async () => ({ landlordId })),
  } as unknown as ContractRepository);
  const persistence = new InvoicePersistenceService(
    invoices as unknown as InvoiceRepository,
    outbox as unknown as OutboxRepository,
  );
  const uow: IUnitOfWork = { run: (work) => work(context) };
  const handler = new InvoiceMarkPaidCommandHandler(
    invoices as unknown as InvoiceRepository,
    uow,
    ownership,
    persistence,
  );
  return {
    invoice,
    landlordId,
    invoices,
    outbox,
    handler,
    context,
    uow,
    ownership,
    persistence,
    command: new InvoiceMarkPaidCommand(invoice.id, landlordId),
  };
}

describe('InvoiceMarkPaidCommandHandler', () => {
  it('records authenticated actor and server time once, without a tenant notification', async () => {
    const s = setup();
    const before = Date.now();
    const result = await s.handler.execute(s.command);
    expect(result.paidAt!.getTime()).toBeGreaterThanOrEqual(before);
    expect(result.paidBy).toBe(s.landlordId);
    expect(result.status).toBe(InvoiceStatus.PAID);
    expect(s.invoices.findByIdForUpdate).toHaveBeenCalledWith(
      s.invoice.id,
      s.context,
    );
    expect(s.invoices.save).toHaveBeenCalledWith(s.invoice, s.context);
    expect(s.outbox.append).toHaveBeenCalledWith(
      [expect.objectContaining({ eventType: 'invoice.marked-paid' })],
      s.context,
    );
    const snapshot = {
      paidAt: result.paidAt,
      paidBy: result.paidBy,
      updatedAt: new Date(result.updatedAt),
    };
    await s.handler.execute(s.command);
    expect({
      paidAt: result.paidAt,
      paidBy: result.paidBy,
      updatedAt: result.updatedAt,
    }).toEqual(snapshot);
    expect(s.invoices.save).toHaveBeenCalledTimes(1);
    expect(s.outbox.append).toHaveBeenCalledTimes(1);
  });

  it.each([InvoiceStatus.PENDING, InvoiceStatus.VOID])(
    'rejects %s without persistence',
    async (status) => {
      const s = setup(status);
      await expect(s.handler.execute(s.command)).rejects.toMatchObject({
        code: 'INVOICE_NOT_ISSUED',
        statusCode: 409,
      });
      expect(s.invoices.save).not.toHaveBeenCalled();
      expect(s.outbox.append).not.toHaveBeenCalled();
    },
  );

  it.each([InvoiceStatus.ISSUED, InvoiceStatus.PAID])(
    'checks ownership before accepting %s',
    async (status) => {
      const s = setup(status);
      await expect(
        s.handler.execute(
          new InvoiceMarkPaidCommand(s.invoice.id, generateUuid()),
        ),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(s.invoices.save).not.toHaveBeenCalled();
      expect(s.outbox.append).not.toHaveBeenCalled();
    },
  );

  it('rejects a missing invoice', async () => {
    const s = setup();
    s.invoices.findByIdForUpdate.mockResolvedValue(null);
    await expect(s.handler.execute(s.command)).rejects.toMatchObject({
      code: 'INVOICE_NOT_FOUND',
    });
    expect(s.invoices.save).not.toHaveBeenCalled();
  });

  it('rejects cancellation of a paid invoice without save or notification', async () => {
    const s = setup(InvoiceStatus.PAID);
    const members = { findActiveByContractAt: jest.fn() };
    const operations = invoiceCancelOperationStub();
    const cancel = new InvoiceCancelCommandHandler(
      s.uow,
      s.ownership,
      operations,
      new InvoiceCancelService(
        s.invoices as unknown as InvoiceRepository,
        s.uow,
        s.persistence,
        members as unknown as ContractMemberRepository,
        operations,
        { reserve: jest.fn(), complete: jest.fn() },
      ),
    );
    await expect(
      cancel.execute(
        new InvoiceCancelCommand(s.invoice.id, s.landlordId, 'Reason'),
      ),
    ).rejects.toMatchObject({ code: 'INVOICE_ALREADY_PAID' });
    expect(s.invoices.save).not.toHaveBeenCalled();
    expect(members.findActiveByContractAt).not.toHaveBeenCalled();
    expect(s.outbox.append).not.toHaveBeenCalled();
  });
});
