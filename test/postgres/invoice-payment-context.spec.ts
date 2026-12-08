import { invoiceCancelOperationStub } from '../support/invoice-cancel-operation-stub';
import { memoryPostgres } from '../support/postgres-memory';
import { CreateInvoicesTable1793867200921 } from 'database/migrations/1793867200921-CreateInvoicesTable';
import { AddInvoicePaid1796000000000 } from 'database/migrations/1796000000000-AddInvoicePaid';
import { AddInvoiceIssuedTenantSnapshot1796051033583 } from 'database/migrations/1796051033583-AddInvoiceIssuedTenantSnapshot';
import { AddInvoiceRentSnapshot1796286894952 } from 'database/migrations/1796286894952-AddInvoiceRentSnapshot';
import { BuildingTypeormEntity } from 'modules/building/infrastructure/persistence/building.typeorm-entity';
import { RoomTypeormEntity } from 'modules/room/infrastructure/persistence/room.typeorm-entity';
import { ContractTypeormEntity } from 'modules/contract/infrastructure/persistence/contract.entity';
import { ContractMemberTypeormEntity } from 'modules/contract/infrastructure/persistence/contract-member.entity';
import { TypeOrmContractRepository } from 'modules/contract/infrastructure/persistence/contract.repository';
import { TypeOrmContractMemberRepository } from 'modules/contract/infrastructure/persistence/contract-member.repository';
import { InvoiceTypeormEntity } from 'modules/invoice/infrastructure/persistence/invoice.typeorm-entity';
import { TypeOrmInvoiceRepository } from 'modules/invoice/infrastructure/persistence/invoice.repository';
import { TypeOrmInvoicePaymentContextAdapter } from 'modules/invoice/infrastructure/persistence/invoice-payment-context.adapter';
import { InvoicePaymentContextQueryHandler } from 'modules/invoice/application/queries/invoice-payment-context/invoice-payment-context.query.handler';
import { InvoicePaymentContextQuery } from 'modules/invoice/application/queries/invoice-payment-context/invoice-payment-context.query';
import { InvoicePaymentAction } from 'modules/invoice/application/ports/invoice-payment-context.port';
import { InvoiceIssueItemService } from 'modules/invoice/application/services/invoice-issue-item.service';
import { InvoiceOwnershipService } from 'modules/invoice/application/services/invoice-ownership.service';
import { InvoicePersistenceService } from 'modules/invoice/application/services/invoice-persistence.service';
import { InvoiceMarkPaidCommandHandler } from 'modules/invoice/application/commands/invoice-mark-paid/invoice-mark-paid.command.handler';
import { InvoiceMarkPaidCommand } from 'modules/invoice/application/commands/invoice-mark-paid/invoice-mark-paid.command';
import { InvoiceCancelService } from 'modules/invoice/application/services/invoice-cancel.service';
import { InvoiceCancelCommandHandler } from 'modules/invoice/application/commands/invoice-cancel/invoice-cancel.command.handler';
import { InvoiceCancelCommand } from 'modules/invoice/application/commands/invoice-cancel/invoice-cancel.command';
import { InvoiceEntity } from 'modules/invoice/domain/entities/invoice.entity';
import { OutboxTypeormEntity } from 'modules/outbox/infrastructure/persistence/outbox.typeorm-entity';
import { TypeOrmOutboxRepository } from 'modules/outbox/infrastructure/persistence/outbox.repository';
import { TypeOrmUnitOfWork } from 'shared/infrastructure/database/transaction/typeorm-unit-of-work';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';

jest.setTimeout(30000);
jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));

const landlordId = generateUuid(),
  representativeId = generateUuid(),
  tenantId = generateUuid(),
  lateLinkedId = generateUuid(),
  newcomerId = generateUuid(),
  departedId = generateUuid(),
  futureId = generateUuid();
const contractId = generateUuid(),
  roomId = generateUuid(),
  buildingId = generateUuid(),
  unlinkedMemberId = generateUuid(),
  legacyId = generateUuid();

describe('Payment context snapshot and migration on disposable PostgreSQL', () => {
  let db: Awaited<ReturnType<typeof memoryPostgres>>;
  let invoices: TypeOrmInvoiceRepository,
    contracts: TypeOrmContractRepository,
    members: TypeOrmContractMemberRepository;
  let uow: TypeOrmUnitOfWork,
    outbox: TypeOrmOutboxRepository,
    persistence: InvoicePersistenceService,
    issue: InvoiceIssueItemService;
  let handler: InvoicePaymentContextQueryHandler;
  const migration = new AddInvoiceIssuedTenantSnapshot1796051033583();
  let nextMonth = 1;

  beforeAll(async () => {
    db = await memoryPostgres([
      BuildingTypeormEntity,
      RoomTypeormEntity,
      ContractTypeormEntity,
      ContractMemberTypeormEntity,
      InvoiceTypeormEntity,
      OutboxTypeormEntity,
    ]);
    db.source.getMetadata(InvoiceTypeormEntity).synchronize = false;
    await db.source.synchronize();
    await db.postgres.exec(
      "CREATE FUNCTION uuid_generate_v4() RETURNS uuid LANGUAGE SQL AS 'SELECT gen_random_uuid()'",
    );
    const runner = db.source.createQueryRunner();
    await new CreateInvoicesTable1793867200921().up(runner);
    await runner.startTransaction();
    await new AddInvoicePaid1796000000000().up(runner);
    await runner.commitTransaction();
    await new AddInvoiceRentSnapshot1796286894952().up(runner);
    await db.postgres.query(
      `INSERT INTO buildings(id,landlord_id,name,address,ward,province,latitude,longitude,status) VALUES ($1,$2,'Building','Street','Ward','Province',16,108,'approved')`,
      [buildingId, landlordId],
    );
    await db.postgres.query(
      `INSERT INTO rooms(id,landlord_id,building_id,name,rent_price,deposit_amount,status) VALUES ($1,$2,$3,'101',100,0,'occupied')`,
      [roomId, landlordId, buildingId],
    );
    await db.postgres.query(
      `INSERT INTO contracts(id,room_id,landlord_id,tenant_id,tenant_name,tenant_phone,status,rent_price,deposit_amount,start_date,end_date) VALUES ($1,$2,$3,$4,'Tenant','0912345678','active',100,0,'2020-01-01','2099-12-31')`,
      [contractId, roomId, landlordId, representativeId],
    );
    for (const [id, joinedAt, leftAt] of [
      [representativeId, '2020-01-01', null],
      [tenantId, '2020-01-01', null],
      [departedId, '2020-01-01', '2020-01-02'],
      [futureId, '2099-01-01', null],
      [landlordId, '2020-01-01', null],
    ]) {
      await db.postgres.query(
        'INSERT INTO contract_members(contract_id,tenant_id,joined_at,left_at) VALUES ($1,$2,$3,$4)',
        [contractId, id, joinedAt, leftAt],
      );
    }
    await db.postgres.query(
      `INSERT INTO contract_members(id,contract_id,tenant_name,tenant_phone,joined_at) VALUES ($1,$2,'Unlinked','0912345679','2020-01-01')`,
      [unlinkedMemberId, contractId],
    );
    await db.postgres.query(
      `INSERT INTO invoices(id,contract_id,code,period,rent_amount,total_amount,status,issued_at) VALUES ($1,$2,'INV-202612-ABCD','2026-12',100,100,'issued','2026-01-01')`,
      [legacyId, contractId],
    );
    invoices = new TypeOrmInvoiceRepository(
      db.source.getRepository(InvoiceTypeormEntity),
    );
    contracts = new TypeOrmContractRepository(
      db.source.getRepository(ContractTypeormEntity),
    );
    members = new TypeOrmContractMemberRepository(
      db.source.getRepository(ContractMemberTypeormEntity),
    );
    uow = new TypeOrmUnitOfWork(db.source);
    outbox = new TypeOrmOutboxRepository(
      db.source.getRepository(OutboxTypeormEntity),
    );
    persistence = new InvoicePersistenceService(invoices, outbox);
    issue = new InvoiceIssueItemService(
      invoices,
      uow,
      persistence,
      contracts,
      members,
    );
    handler = new InvoicePaymentContextQueryHandler(
      new TypeOrmInvoicePaymentContextAdapter(
        db.source.getRepository(InvoiceTypeormEntity),
      ),
    );
  });
  afterAll(async () => db?.close());

  const read = (
    id: Uuid,
    actor = landlordId,
    action = InvoicePaymentAction.READ,
  ) => handler.execute(new InvoicePaymentContextQuery(id, actor, action));
  async function pending() {
    const invoice = InvoiceEntity.create({
      contractId,
      period: `2026-${String(nextMonth++).padStart(2, '0')}`,
      calculation: {
        rentUnitPrice: null,
        rentProrateRatio: null,
        rentAmount: '100',
        breakdown: [],
      },
    });
    invoice.updateExtras([{ name: 'Other', amount: '99999999999899' }], null);
    await invoices.save(invoice);
    return invoice;
  }
  async function migrate(direction: 'up' | 'down') {
    const runner = db.source.createQueryRunner();
    await runner.startTransaction();
    try {
      await migration[direction](runner);
      await runner.commitTransaction();
    } catch (error) {
      await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }
  }

  it('runs generated up/down/up, preserving legacy rows with null snapshots and no backfill', async () => {
    const rows = async () =>
      (
        await db.postgres.query<Record<string, unknown>>(
          'SELECT * FROM invoices ORDER BY id',
        )
      ).rows;
    const before = await rows();
    await migrate('up');
    expect(await rows()).toEqual(
      before.map((row) => ({ ...row, issued_tenant_ids: null })),
    );
    expect(await read(legacyId)).toMatchObject({
      tenantIds: [],
      tenantSnapshotAvailable: false,
    });
    await expect(read(legacyId, representativeId)).rejects.toMatchObject({
      statusCode: 404,
      code: 'INVOICE_NOT_FOUND',
    });
    await migrate('down');
    expect(await rows()).toEqual(before);
    await migrate('up');
    expect((await invoices.findById(legacyId))!.issuedTenantIds).toBeNull();
  });

  it('persists the eligible representative and members atomically with issue/outbox, independent of subsequent membership', async () => {
    const invoice = await pending();
    expect((await invoices.findById(invoice.id))!.issuedTenantIds).toBeNull();
    expect(await read(invoice.id)).toMatchObject({
      invoiceStatus: 'pending',
      tenantSnapshotAvailable: false,
      totalAmount: '99999999999999',
    });
    await expect(read(invoice.id, tenantId)).rejects.toMatchObject({
      statusCode: 404,
    });
    await issue.issue(invoice.id, landlordId);
    const restored = (await invoices.findById(invoice.id))!;
    expect(restored.issuedTenantIds?.slice().sort()).toEqual(
      [representativeId, tenantId].sort(),
    );
    expect(await read(invoice.id, representativeId)).toMatchObject({
      invoiceStatus: 'issued',
      tenantSnapshotAvailable: true,
      totalAmount: '99999999999999',
    });
    const events = (
      await db.postgres.query<{
        event_type: string;
        payload: { recipientUserIds: Uuid[] };
      }>(
        'SELECT event_type,payload FROM outbox_messages WHERE aggregate_id=$1',
        [invoice.id],
      )
    ).rows;
    expect(events.map((row) => row.event_type).sort()).toEqual(
      ['invoice.issued', 'notification.requested'].sort(),
    );
    const notification = events.find(
      (row) => row.event_type === 'notification.requested',
    )!;
    expect(
      (notification.payload as { recipientUserIds: Uuid[] }).recipientUserIds
        .slice()
        .sort(),
    ).toEqual([representativeId, tenantId].sort());
    await db.postgres.query(
      'UPDATE contract_members SET left_at = CURRENT_DATE WHERE contract_id=$1 AND tenant_id=$2',
      [contractId, tenantId],
    );
    await db.postgres.query(
      'INSERT INTO contract_members(contract_id,tenant_id,joined_at) VALUES ($1,$2,CURRENT_DATE)',
      [contractId, newcomerId],
    );
    await db.postgres.query(
      'UPDATE contract_members SET tenant_id=$1 WHERE id=$2',
      [lateLinkedId, unlinkedMemberId],
    );
    expect((await read(invoice.id, tenantId)).tenantIds).toContain(tenantId);
    for (const actor of [
      newcomerId,
      lateLinkedId,
      departedId,
      futureId,
      generateUuid(),
    ])
      await expect(read(invoice.id, actor)).rejects.toMatchObject({
        code: 'INVOICE_NOT_FOUND',
      });
    await expect(
      read(invoice.id, tenantId, InvoicePaymentAction.WRITE),
    ).rejects.toMatchObject({ statusCode: 404 });
    await new InvoiceMarkPaidCommandHandler(
      invoices,
      uow,
      new InvoiceOwnershipService(contracts),
      persistence,
    ).execute(new InvoiceMarkPaidCommand(invoice.id, landlordId));
    expect((await invoices.findById(invoice.id))!.issuedTenantIds).toEqual(
      restored.issuedTenantIds,
    );
    expect(await read(invoice.id, tenantId)).toMatchObject({
      invoiceStatus: 'paid',
      tenantIds: restored.issuedTenantIds,
    });
    const other = await pending();
    await issue.issue(other.id, landlordId);
    const snapshot = (await invoices.findById(other.id))!.issuedTenantIds;
    const operations = invoiceCancelOperationStub();
    await new InvoiceCancelCommandHandler(
      uow,
      new InvoiceOwnershipService(contracts),
      operations,
      new InvoiceCancelService(
        invoices,
        uow,
        persistence,
        members,
        operations,
        {
          reserve: async () => ({ status: 'reserved' }),
          complete: async () => true,
        },
      ),
    ).execute(
      new InvoiceCancelCommand(
        other.id,
        landlordId,
        'Correction',
        generateUuid(),
      ),
    );
    expect((await invoices.findById(other.id))!.issuedTenantIds).toEqual(
      snapshot,
    );
    expect(await read(other.id, representativeId)).toMatchObject({
      invoiceStatus: 'void',
      tenantIds: snapshot,
    });
  });

  it('rolls back status/snapshot/outbox together on outbox failure', async () => {
    const invoice = await pending();
    const before = (await db.postgres.query('SELECT * FROM outbox_messages'))
      .rows;
    const append = jest
      .spyOn(outbox, 'append')
      .mockRejectedValueOnce(new Error('Outbox unavailable'));
    try {
      await expect(issue.issue(invoice.id, landlordId)).rejects.toThrow(
        'Outbox unavailable',
      );
    } finally {
      append.mockRestore();
    }
    expect((await invoices.findById(invoice.id))!).toMatchObject({
      status: 'pending',
      issuedTenantIds: null,
      issuedAt: null,
    });
    expect(
      (await db.postgres.query('SELECT * FROM outbox_messages')).rows,
    ).toEqual(before);
  });

  it('round trips an empty snapshot, rejects unissued snapshots in DB and hides missing/soft deleted resources', async () => {
    await db.postgres.query(
      'UPDATE contract_members SET left_at=CURRENT_DATE WHERE contract_id=$1 AND joined_at <= CURRENT_DATE AND left_at IS NULL',
      [contractId],
    );
    const invoice = await pending();
    await issue.issue(invoice.id, landlordId);
    expect((await invoices.findById(invoice.id))!.issuedTenantIds).toEqual([]);
    expect(await read(invoice.id)).toMatchObject({
      tenantIds: [],
      tenantSnapshotAvailable: true,
    });
    await expect(read(invoice.id, representativeId)).rejects.toMatchObject({
      statusCode: 404,
    });
    const unissued = await pending();
    await expect(
      db.postgres.query(
        'UPDATE invoices SET issued_tenant_ids=ARRAY[$1]::uuid[] WHERE id=$2',
        [tenantId, unissued.id],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(read(generateUuid())).rejects.toMatchObject({
      code: 'INVOICE_NOT_FOUND',
    });
    await db.postgres.query('UPDATE invoices SET is_deleted=true WHERE id=$1', [
      invoice.id,
    ]);
    await expect(read(invoice.id)).rejects.toMatchObject({
      code: 'INVOICE_NOT_FOUND',
    });
    await db.postgres.query(
      'UPDATE contracts SET is_deleted=true WHERE id=$1',
      [contractId],
    );
    await expect(read(legacyId)).rejects.toMatchObject({
      code: 'INVOICE_NOT_FOUND',
    });
  });
});
