import { DataSource } from 'typeorm';
import { ContractMemberTypeormEntity } from 'modules/contract/infrastructure/persistence/contract-member.entity';
import { TypeOrmContractMemberRepository } from 'modules/contract/infrastructure/persistence/contract-member.repository';
import { ContractTypeormEntity } from 'modules/contract/infrastructure/persistence/contract.entity';
import { TypeOrmContractRepository } from 'modules/contract/infrastructure/persistence/contract.repository';
import { InvoiceCancelCommand } from 'modules/invoice/application/commands/invoice-cancel/invoice-cancel.command';
import { InvoiceCancelCommandHandler } from 'modules/invoice/application/commands/invoice-cancel/invoice-cancel.command.handler';
import type { InvoiceVoidReservation } from 'modules/invoice/application/ports/invoice-void-payment.port';
import { InvoiceOwnershipService } from 'modules/invoice/application/services/invoice-ownership.service';
import { InvoicePersistenceService } from 'modules/invoice/application/services/invoice-persistence.service';
import { InvoiceCode } from 'modules/invoice/domain/value-objects/invoice-code.vo';
import { ReadingPeriod } from 'modules/meter-reading/domain/value-objects/reading-period.vo';
import { InvoiceCancelPhase } from 'modules/invoice/domain/enums/invoice-cancel-phase.enum';
import { TypeOrmInvoiceCancelOperationRepository } from 'modules/invoice/infrastructure/persistence/invoice-cancel-operation.repository';
import { InvoiceCancelOperationTypeormEntity } from 'modules/invoice/infrastructure/persistence/invoice-cancel-operation.typeorm-entity';
import { TypeOrmInvoiceRepository } from 'modules/invoice/infrastructure/persistence/invoice.repository';
import { InvoiceTypeormEntity } from 'modules/invoice/infrastructure/persistence/invoice.typeorm-entity';
import { TypeOrmOutboxRepository } from 'modules/outbox/infrastructure/persistence/outbox.repository';
import { OutboxTypeormEntity } from 'modules/outbox/infrastructure/persistence/outbox.typeorm-entity';
import { generateUuid, type Uuid } from 'shared/domain/value-objects/uuid.vo';
import { typeOrmBaseOptions } from 'shared/infrastructure/database/typeorm-base-options';
import { TypeOrmUnitOfWork } from 'shared/infrastructure/database/transaction/typeorm-unit-of-work';

jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));

function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const url = process.env.P14_CANCEL_TEST_DATABASE_URL;
const describePostgres = url ? describe : describe.skip;

describePostgres('P14-05e cancellation on PostgreSQL', () => {
  let db: DataSource;
  let outbox: TypeOrmOutboxRepository;
  let invoiceId: Uuid;
  let command: InvoiceCancelCommand;
  let handler: InvoiceCancelCommandHandler;
  let transaction: TypeOrmUnitOfWork;
  const landlordId = generateUuid();
  const tenantId = generateUuid();
  const reserve = jest.fn(async (): Promise<InvoiceVoidReservation> => ({
    status: 'reserved',
  }));
  const complete = jest.fn(
    async (_invoiceId: Uuid, _requestId: Uuid, _succeeded: boolean) => true,
  );

  beforeAll(async () => {
    if (!url || new URL(url).pathname !== '/tenancy_p14_test') {
      throw new Error(
        'Use a disposable tenancy_p14_test database with the P14-05e migration applied',
      );
    }
    db = await new DataSource({ ...typeOrmBaseOptions, url }).initialize();
  });
  afterAll(async () => db?.destroy());

  beforeEach(async () => {
    reserve.mockReset().mockResolvedValue({ status: 'reserved' });
    complete.mockReset().mockResolvedValue(true);
    transaction = new TypeOrmUnitOfWork(db);
    outbox = new TypeOrmOutboxRepository(db.getRepository(OutboxTypeormEntity));
    const invoices = new TypeOrmInvoiceRepository(
      db.getRepository(InvoiceTypeormEntity),
    );
    handler = new InvoiceCancelCommandHandler(
      invoices,
      transaction,
      new InvoiceOwnershipService(
        new TypeOrmContractRepository(db.getRepository(ContractTypeormEntity)),
      ),
      new InvoicePersistenceService(invoices, outbox),
      new TypeOrmContractMemberRepository(
        db.getRepository(ContractMemberTypeormEntity),
      ),
      new TypeOrmInvoiceCancelOperationRepository(
        db.getRepository(InvoiceCancelOperationTypeormEntity),
      ),
      { reserve, complete },
    );

    const buildingId = generateUuid();
    const roomId = generateUuid();
    const contractId = generateUuid();
    invoiceId = generateUuid();
    command = new InvoiceCancelCommand(
      invoiceId,
      landlordId,
      'Meter correction',
      generateUuid(),
    );
    await db.query(
      "INSERT INTO buildings(id,landlord_id,name,address,ward,province,latitude,longitude,status) VALUES ($1,$2,'Building','Street','Ward','Province',16,108,'approved')",
      [buildingId, landlordId],
    );
    await db.query(
      "INSERT INTO rooms(id,landlord_id,building_id,name,rent_price,deposit_amount,status) VALUES ($1,$2,$3,'101',100,0,'occupied')",
      [roomId, landlordId, buildingId],
    );
    await db.query(
      "INSERT INTO contracts(id,room_id,landlord_id,tenant_id,tenant_name,tenant_phone,status,rent_price,deposit_amount,start_date,end_date) VALUES ($1,$2,$3,$4,'Tenant','0912345678','active',100,0,'2026-01-01','2026-12-31')",
      [contractId, roomId, landlordId, tenantId],
    );
    await db.query(
      "INSERT INTO contract_members(contract_id,tenant_id,joined_at) VALUES ($1,$2,'2026-01-01')",
      [contractId, tenantId],
    );
    await db.query(
      "INSERT INTO invoices(id,contract_id,code,period,rent_amount,total_amount,status,issued_at) VALUES ($1,$2,$3,'2026-06',100,100,'issued','2026-06-01')",
      [
        invoiceId,
        contractId,
        InvoiceCode.generate(ReadingPeriod.create('2026-06')).value,
      ],
    );
  });

  async function invoiceStatus() {
    return (
      await db
        .getRepository(InvoiceTypeormEntity)
        .findOneByOrFail({ id: invoiceId })
    ).status;
  }

  function operation() {
    return db
      .getRepository(InvoiceCancelOperationTypeormEntity)
      .findOneByOrFail({ requestId: command.requestId! });
  }

  async function eventTypes() {
    const rows: { event_type: string }[] = await db.query(
      'SELECT event_type FROM outbox_messages WHERE aggregate_id = $1 ORDER BY sequence',
      [invoiceId],
    );
    return rows.map((row) => row.event_type);
  }

  it('keeps the invoice issued when Payment cannot receive the reservation', async () => {
    reserve.mockResolvedValueOnce({ status: 'unavailable' });
    await expect(handler.execute(command)).rejects.toMatchObject({
      statusCode: 503,
      code: 'DEPENDENCY_UNAVAILABLE',
    });
    expect(await invoiceStatus()).toBe('issued');
    expect(await operation()).toMatchObject({
      phase: InvoiceCancelPhase.RESERVING,
      unresolvedReservations: 0,
    });
    expect(complete).not.toHaveBeenCalled();
    expect(await eventTypes()).toEqual([]);
    await expect(handler.execute(command)).resolves.toMatchObject({
      status: 'succeeded',
    });
  });

  it('holds pending across a lost reservation response and replays the same UUID', async () => {
    reserve.mockResolvedValueOnce({ status: 'uncertain' });
    await expect(handler.execute(command)).resolves.toEqual({
      status: 'pending',
      requestId: command.requestId,
      invoiceStatus: 'issued',
    });
    expect(await invoiceStatus()).toBe('issued');
    expect(complete).not.toHaveBeenCalled();

    // A subsequent definitive denial does not prove the earlier request never reserved.
    reserve.mockResolvedValueOnce({
      status: 'denied',
      code: 'INVOICE_PAYMENT_CLOSING',
    });
    await expect(handler.execute(command)).resolves.toMatchObject({
      status: 'pending',
    });
    await expect(handler.execute(command)).resolves.toMatchObject({
      status: 'succeeded',
    });
    expect(reserve.mock.calls).toEqual(
      Array(3).fill([invoiceId, landlordId, command.requestId]),
    );
    expect(await eventTypes()).toEqual([
      'invoice.voided',
      'notification.requested',
    ]);
  });

  it('re-reads a committed void after loss of commit acknowledgement and only sends true', async () => {
    const run = transaction.run.bind(transaction);
    let commits = 0;
    jest.spyOn(transaction, 'run').mockImplementation(async (work) => {
      const result = await run(work);
      if (++commits === 2) throw new Error('Commit reply lost');
      return result;
    });
    complete.mockImplementationOnce(async () => {
      expect(await invoiceStatus()).toBe('void');
      return true;
    });
    await expect(handler.execute(command)).resolves.toMatchObject({
      status: 'succeeded',
    });
    expect(complete.mock.calls).toEqual([[invoiceId, command.requestId, true]]);
    expect(await operation()).toMatchObject({
      phase: InvoiceCancelPhase.SUCCEEDED,
    });
    expect(await eventTypes()).toHaveLength(2);
  });

  it('returns pending when the commit and the subsequent verification are unavailable', async () => {
    const run = transaction.run.bind(transaction);
    let attempts = 0;
    jest.spyOn(transaction, 'run').mockImplementation(async (work) => {
      const attempt = ++attempts;
      if (attempt === 3) throw new Error('Database verification unavailable');
      const result = await run(work);
      if (attempt === 2) throw new Error('Commit reply lost');
      return result;
    });
    await expect(handler.execute(command)).resolves.toMatchObject({
      status: 'pending',
    });
    expect(await invoiceStatus()).toBe('void');
    expect(complete).not.toHaveBeenCalled();
    await expect(handler.execute(command)).resolves.toMatchObject({
      status: 'succeeded',
    });
    expect(complete.mock.calls).toEqual([[invoiceId, command.requestId, true]]);
  });

  it('replays true after a lost completion response and only writes one pair of events', async () => {
    complete.mockResolvedValueOnce(false);
    await expect(handler.execute(command)).resolves.toEqual({
      status: 'pending',
      requestId: command.requestId,
      invoiceStatus: 'void',
    });
    expect(await operation()).toMatchObject({
      phase: InvoiceCancelPhase.VOID_COMMITTED,
    });
    await expect(handler.execute(command)).resolves.toMatchObject({
      status: 'succeeded',
    });
    expect(reserve).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls).toEqual(
      Array(2).fill([invoiceId, command.requestId, true]),
    );
    expect(await eventTypes()).toHaveLength(2);
  });

  it('keeps a rollback fenced when Payment release response is lost', async () => {
    jest
      .spyOn(outbox, 'append')
      .mockRejectedValueOnce(new Error('Outbox write failed'));
    complete.mockResolvedValueOnce(false);
    await expect(handler.execute(command)).resolves.toEqual({
      status: 'pending',
      requestId: command.requestId,
      invoiceStatus: 'issued',
    });
    expect(await operation()).toMatchObject({
      phase: InvoiceCancelPhase.RELEASE_PENDING,
    });
    await expect(handler.execute(command)).rejects.toMatchObject({
      code: 'DEPENDENCY_UNAVAILABLE',
    });
    expect(await operation()).toMatchObject({
      phase: InvoiceCancelPhase.FAILED,
    });
    expect(await invoiceStatus()).toBe('issued');
    expect(reserve).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls).toEqual(
      Array(2).fill([invoiceId, command.requestId, false]),
    );
    expect(await eventTypes()).toEqual([]);
  });

  it('serializes simultaneous replays, then rejects another reason and another actor', async () => {
    const otherAttempt = gate();
    const firstAttempt = gate();
    reserve.mockImplementationOnce(async () => {
      firstAttempt.resolve();
      await otherAttempt.promise;
      return { status: 'reserved' };
    });
    const first = handler.execute(command);
    await firstAttempt.promise;
    const second = handler.execute(command);
    expect((await second).status).toBe('succeeded');
    otherAttempt.resolve();
    expect(await first).toEqual(await second);
    expect(complete.mock.calls.every((call) => call[2])).toBe(true);
    expect(await eventTypes()).toEqual([
      'invoice.voided',
      'notification.requested',
    ]);
    await expect(
      handler.execute(
        new InvoiceCancelCommand(
          invoiceId,
          landlordId,
          'Different reason',
          command.requestId,
        ),
      ),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
    await expect(
      handler.execute(
        new InvoiceCancelCommand(
          invoiceId,
          generateUuid(),
          command.reason,
          command.requestId,
        ),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('fences a known rollback before release and prevents a concurrent reservation replay from voiding', async () => {
    const firstAttempt = gate();
    const otherAttempt = gate();
    reserve.mockImplementationOnce(async () => {
      firstAttempt.resolve();
      await otherAttempt.promise;
      return { status: 'reserved' };
    });
    jest
      .spyOn(outbox, 'append')
      .mockRejectedValueOnce(new Error('Outbox write failed'));
    const first = handler.execute(command);
    await firstAttempt.promise;
    await expect(handler.execute(command)).rejects.toMatchObject({
      code: 'DEPENDENCY_UNAVAILABLE',
    });
    otherAttempt.resolve();
    await expect(first).rejects.toMatchObject({
      code: 'DEPENDENCY_UNAVAILABLE',
    });
    expect(complete.mock.calls).toEqual([
      [invoiceId, command.requestId, false],
    ]);
    expect(await operation()).toMatchObject({
      phase: InvoiceCancelPhase.FAILED,
    });
    expect(await invoiceStatus()).toBe('issued');
    expect(await eventTypes()).toEqual([]);
  });
});
