import { BillingSettingTypeormEntity } from 'modules/billing-setting/infrastructure/persistence/billing-setting.typeorm-entity';
import { AddInvoiceIssuedTenantSnapshot1796051033583 } from 'database/migrations/1796051033583-AddInvoiceIssuedTenantSnapshot';
import { AddInvoiceRentSnapshot1796286894952 } from 'database/migrations/1796286894952-AddInvoiceRentSnapshot';
import { memoryPostgres } from '../support/postgres-memory';
import { CreateInvoicesTable1793867200921 } from 'database/migrations/1793867200921-CreateInvoicesTable';
import { AddInvoicePaid1796000000000 } from 'database/migrations/1796000000000-AddInvoicePaid';
import { BuildingTypeormEntity } from 'modules/building/infrastructure/persistence/building.typeorm-entity';
import { RoomTypeormEntity } from 'modules/room/infrastructure/persistence/room.typeorm-entity';
import { ContractTypeormEntity } from 'modules/contract/infrastructure/persistence/contract.entity';
import { ContractMemberTypeormEntity } from 'modules/contract/infrastructure/persistence/contract-member.entity';
import { LandlordLockStateTypeormEntity } from 'modules/landlord-lock/infrastructure/persistence/landlord-lock-state.typeorm-entity';
import { InvoiceTypeormEntity } from 'modules/invoice/infrastructure/persistence/invoice.typeorm-entity';
import { TypeOrmInvoiceReadAdapter } from 'modules/invoice/infrastructure/persistence/invoice-read.adapter';
import { TypeOrmInvoiceRepository } from 'modules/invoice/infrastructure/persistence/invoice.repository';
import { TypeOrmContractRepository } from 'modules/contract/infrastructure/persistence/contract.repository';
import { ContractSettlementAdapter } from 'modules/contract/infrastructure/persistence/contract-settlement.adapter';
import { TypeOrmMeterReadingRepository } from 'modules/meter-reading/infrastructure/persistence/meter-reading.repository';
import { MeterReadingTypeormEntity } from 'modules/meter-reading/infrastructure/persistence/meter-reading.typeorm-entity';
import { TypeOrmUnitOfWork } from 'shared/infrastructure/database/transaction/typeorm-unit-of-work';
import { InvoiceMarkPaidCommandHandler } from 'modules/invoice/application/commands/invoice-mark-paid/invoice-mark-paid.command.handler';
import { InvoiceMarkPaidCommand } from 'modules/invoice/application/commands/invoice-mark-paid/invoice-mark-paid.command';
import { InvoiceOwnershipService } from 'modules/invoice/application/services/invoice-ownership.service';
import { InvoicePersistenceService } from 'modules/invoice/application/services/invoice-persistence.service';
import { InvoiceGenerationService } from 'modules/invoice/application/services/invoice-generation.service';
import { InvoiceCalculationLoaderService } from 'modules/invoice/application/services/invoice-calculation-loader.service';
import { InvoiceGenerateCommand } from 'modules/invoice/application/commands/invoice-generate/invoice-generate.command';
import { OutboxTypeormEntity } from 'modules/outbox/infrastructure/persistence/outbox.typeorm-entity';
import { TypeOrmOutboxRepository } from 'modules/outbox/infrastructure/persistence/outbox.repository';
import { InvoiceDetailResponseDto } from 'modules/invoice/presentation/http/responses/invoice-detail.response.dto';
import { InvoiceTenantDetailResponseDto } from 'modules/invoice/presentation/http/responses/invoice-tenant-detail.response.dto';
import { ReadingPeriod } from 'modules/meter-reading/domain/value-objects/reading-period.vo';
import { InvoiceStatus } from 'modules/invoice/domain/enums/invoice-status.enum';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

jest.setTimeout(30000);
jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));
jest.mock('@nestjs/swagger', () => ({
  ApiProperty: () => () => undefined,
  ApiPropertyOptional: () => () => undefined,
  OmitType: (base: unknown) => base,
}));

describe('P13-07 migration and invoice queries on disposable PostgreSQL', () => {
  let db: Awaited<ReturnType<typeof memoryPostgres>>;
  const landlordId = generateUuid(),
    tenantId = generateUuid(),
    memberId = generateUuid(),
    departedId = generateUuid();
  const contractId = generateUuid(),
    roomId = generateUuid(),
    buildingId = generateUuid();
  const ids = Array.from({ length: 4 }, () => generateUuid());
  const migration = new AddInvoicePaid1796000000000();
  let invoices: TypeOrmInvoiceRepository;
  let reads: TypeOrmInvoiceReadAdapter;
  let uow: TypeOrmUnitOfWork;

  beforeAll(async () => {
    db = await memoryPostgres([
      BuildingTypeormEntity,
      RoomTypeormEntity,
      ContractTypeormEntity,
      ContractMemberTypeormEntity,
      LandlordLockStateTypeormEntity,
      InvoiceTypeormEntity,
      BillingSettingTypeormEntity,
      MeterReadingTypeormEntity,
      OutboxTypeormEntity,
    ]);
    db.source.getMetadata(InvoiceTypeormEntity).synchronize = false;
    await db.source.synchronize();
    await db.postgres.exec(
      "CREATE FUNCTION uuid_generate_v4() RETURNS uuid LANGUAGE SQL AS 'SELECT gen_random_uuid()'",
    );
    await new CreateInvoicesTable1793867200921().up(
      db.source.createQueryRunner(),
    );
    await new AddInvoiceIssuedTenantSnapshot1796051033583().up(
      db.source.createQueryRunner(),
    );
    await new AddInvoiceRentSnapshot1796286894952().up(
      db.source.createQueryRunner(),
    );
    await db.postgres.query(
      `INSERT INTO buildings(id,landlord_id,name,address,ward,province,latitude,longitude,status) VALUES ($1,$2,'Building','Street','Ward','Province',16,108,'approved')`,
      [buildingId, landlordId],
    );
    await db.postgres.query(
      `INSERT INTO rooms(id,landlord_id,building_id,name,rent_price,deposit_amount,status) VALUES ($1,$2,$3,'101',100,0,'occupied')`,
      [roomId, landlordId, buildingId],
    );
    await db.postgres.query(
      `INSERT INTO contracts(id,room_id,landlord_id,tenant_id,tenant_name,tenant_phone,status,rent_price,deposit_amount,start_date,end_date) VALUES ($1,$2,$3,$4,'Tenant','0912345678','active',100,0,'2026-01-01','2026-12-31')`,
      [contractId, roomId, landlordId, tenantId],
    );
    await db.postgres.query(
      `INSERT INTO contract_members(contract_id,tenant_id,joined_at,left_at) VALUES ($1,$2,'2026-01-01',NULL),($1,$3,'2026-01-01','2026-01-02')`,
      [contractId, memberId, departedId],
    );
    for (let n = 0; n < 4; n++) {
      const status = ['issued', 'pending', 'void', 'issued'][n];
      await db.postgres.query(
        `INSERT INTO invoices(id,contract_id,code,period,rent_amount,total_amount,status,issued_at) VALUES ($1,$2,$3,$4,100,100,$5,$6)`,
        [
          ids[n],
          contractId,
          `INV-2026${String(n + 8).padStart(2, '0')}-ABCD`,
          `2026-${String(n + 8).padStart(2, '0')}`,
          status,
          status === 'issued' ? '2026-08-01T00:00:00Z' : null,
        ],
      );
    }
    invoices = new TypeOrmInvoiceRepository(
      db.source.getRepository(InvoiceTypeormEntity),
    );
    reads = new TypeOrmInvoiceReadAdapter(
      db.source.getRepository(InvoiceTypeormEntity),
    );
    uow = new TypeOrmUnitOfWork(db.source);
  });
  afterAll(async () => db?.close());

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

  it('runs transactional up/down/up with existing rows and defaults intact', async () => {
    const before = (
      await db.postgres.query<Record<string, unknown>>(
        'SELECT * FROM invoices ORDER BY id',
      )
    ).rows;
    await migrate('up');
    expect(
      (
        await db.postgres.query<Record<string, unknown>>(
          'SELECT * FROM invoices ORDER BY id',
        )
      ).rows,
    ).toEqual(before.map((row) => ({ ...row, paid_at: null, paid_by: null })));
    await migrate('down');
    expect(
      (
        await db.postgres.query<Record<string, unknown>>(
          'SELECT * FROM invoices ORDER BY id',
        )
      ).rows,
    ).toEqual(before);
    await migrate('up');
    expect(
      (
        await db.postgres.query(
          "SELECT column_default FROM information_schema.columns WHERE table_name='invoices' AND column_name='status'",
        )
      ).rows,
    ).toEqual([{ column_default: "'pending'::invoice_status_enum" }]);
  });

  it('locks and persists one collection event, replays unchanged, and rolls back atomically if outbox append fails', async () => {
    const contracts = new TypeOrmContractRepository(
      db.source.getRepository(ContractTypeormEntity),
    );
    const outbox = new TypeOrmOutboxRepository(
      db.source.getRepository(OutboxTypeormEntity),
    );
    const handler = new InvoiceMarkPaidCommandHandler(
      invoices,
      uow,
      new InvoiceOwnershipService(contracts),
      new InvoicePersistenceService(invoices, outbox),
    );
    const command = new InvoiceMarkPaidCommand(ids[0], landlordId);
    const first = await handler.execute(command);
    expect(first.status).toBe(InvoiceStatus.PAID);
    expect(first.paidBy).toBe(landlordId);
    const row = (
      await db.postgres.query('SELECT * FROM invoices WHERE id=$1', [ids[0]])
    ).rows;
    const events = (await db.postgres.query('SELECT * FROM outbox_messages'))
      .rows;
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ event_type: 'invoice.marked-paid' });
    await handler.execute(command);
    expect(
      (await db.postgres.query('SELECT * FROM invoices WHERE id=$1', [ids[0]]))
        .rows,
    ).toEqual(row);
    expect(
      (await db.postgres.query('SELECT * FROM outbox_messages')).rows,
    ).toEqual(events);
    await expect(
      handler.execute(new InvoiceMarkPaidCommand(ids[0], generateUuid())),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const append = jest
      .spyOn(outbox, 'append')
      .mockRejectedValueOnce(new Error('Outbox failure'));
    await expect(
      handler.execute(new InvoiceMarkPaidCommand(ids[3], landlordId)),
    ).rejects.toThrow('Outbox failure');
    append.mockRestore();
    expect((await invoices.findById(ids[3]))!.status).toBe(
      InvoiceStatus.ISSUED,
    );
    expect((await invoices.findById(ids[3]))!.paidAt).toBeNull();
  });

  it('exposes paid and void to representative/current member, hides pending/foreign/departed and supports landlord paid filter', async () => {
    for (const user of [tenantId, memberId]) {
      const page = await reads.findPageByTenant(user, {
        pageNo: 1,
        pageSize: 20,
      });
      expect(page.data.map((row) => row.id).sort()).toEqual(
        [ids[0], ids[2], ids[3]].sort(),
      );
      expect(page.data.find((row) => row.id === ids[0])).toMatchObject({
        invoiceStatus: 'paid',
        paidAt: expect.any(Date),
      });
      const view = await reads.findIssuedByIdForTenant(ids[0], user);
      const dto = InvoiceTenantDetailResponseDto.fromView(view!);
      expect(dto).toMatchObject({
        invoiceStatus: 'paid',
        paidAt: expect.any(Date),
      });
      expect(dto).not.toHaveProperty('paidBy');
      expect(dto).not.toHaveProperty('voidReason');
      const voidView = await reads.findIssuedByIdForTenant(ids[2], user);
      expect(InvoiceTenantDetailResponseDto.fromView(voidView!)).toMatchObject({
        invoiceStatus: 'void',
      });
      expect(
        InvoiceTenantDetailResponseDto.fromView(voidView!),
      ).not.toHaveProperty('voidReason');
      expect(await reads.findIssuedByIdForTenant(ids[1], user)).toBeNull();
    }
    for (const user of [departedId, generateUuid()]) {
      expect(
        (await reads.findPageByTenant(user, { pageNo: 1, pageSize: 20 })).data,
      ).toEqual([]);
      expect(await reads.findIssuedByIdForTenant(ids[0], user)).toBeNull();
      expect(await reads.findIssuedByIdForTenant(ids[2], user)).toBeNull();
    }
    const owner = await reads.findPage(landlordId, {
      pageNo: 1,
      pageSize: 20,
      filter: { status: InvoiceStatus.PAID },
    });
    expect(owner.data).toHaveLength(1);
    expect(owner.data[0]).toMatchObject({
      id: ids[0],
      paidAt: expect.any(Date),
    });
    expect(
      InvoiceDetailResponseDto.fromView((await reads.findById(ids[0]))!),
    ).not.toHaveProperty('paidBy');
    expect(
      InvoiceDetailResponseDto.fromView((await reads.findById(ids[1]))!).paidAt,
    ).toBeNull();
  });

  it('keeps paid unique/open, skips generation before calculation, permits settlement and locks meter edits', async () => {
    expect(
      (await invoices.findOpenByContractPeriod(contractId, '2026-08'))!.status,
    ).toBe(InvoiceStatus.PAID);
    await expect(
      db.postgres.query(
        `INSERT INTO invoices(contract_id,code,period,rent_amount,total_amount) VALUES ($1,'INV-202608-EFGH','2026-08',100,100)`,
        [contractId],
      ),
    ).rejects.toMatchObject({ code: '23505' });
    const calculate = jest.fn();
    const contracts = new TypeOrmContractRepository(
      db.source.getRepository(ContractTypeormEntity),
    );
    const generation = new InvoiceGenerationService(
      contracts,
      invoices,
      uow,
      { calculate } as unknown as InvoiceCalculationLoaderService,
      new InvoicePersistenceService(
        invoices,
        new TypeOrmOutboxRepository(
          db.source.getRepository(OutboxTypeormEntity),
        ),
      ),
    );
    await expect(
      generation.generate(
        contractId,
        new InvoiceGenerateCommand(
          landlordId,
          buildingId,
          ReadingPeriod.create('2026-08'),
        ),
      ),
    ).resolves.toBeNull();
    expect(calculate).not.toHaveBeenCalled();
    const settlement = new ContractSettlementAdapter();
    const readings = new TypeOrmMeterReadingRepository(
      db.source.getRepository(MeterReadingTypeormEntity),
    );
    await uow.run(async (ctx) => {
      expect(await settlement.isPeriodSettled(contractId, '2026-08', ctx)).toBe(
        true,
      );
      expect(await settlement.isPeriodSettled(contractId, '2026-09', ctx)).toBe(
        false,
      );
      expect(await settlement.isPeriodSettled(contractId, '2026-10', ctx)).toBe(
        false,
      );
      expect(await settlement.isPeriodSettled(contractId, '2026-11', ctx)).toBe(
        true,
      );
      expect(await readings.hasIssuedInvoice(roomId, '2026-08', ctx)).toBe(
        true,
      );
      expect(await readings.hasIssuedInvoice(roomId, '2026-09', ctx)).toBe(
        false,
      );
    });
  });

  it('enforces collection invariants and refuses rollback even for soft-deleted paid invoices', async () => {
    for (const sql of [
      "UPDATE invoices SET status='paid' WHERE id=$1",
      'UPDATE invoices SET paid_at=now() WHERE id=$1',
      "UPDATE invoices SET status='paid',paid_at='2026-01-01',paid_by=gen_random_uuid() WHERE id=$1",
    ])
      await expect(db.postgres.query(sql, [ids[3]])).rejects.toMatchObject({
        code: '23514',
      });
    const before = (
      await db.postgres.query<Record<string, unknown>>(
        'SELECT * FROM invoices ORDER BY id',
      )
    ).rows;
    await expect(migrate('down')).rejects.toThrow('collection records exist');
    expect(
      (
        await db.postgres.query<Record<string, unknown>>(
          'SELECT * FROM invoices ORDER BY id',
        )
      ).rows,
    ).toEqual(before);
    await db.postgres.query('UPDATE invoices SET is_deleted=true WHERE id=$1', [
      ids[0],
    ]);
    await expect(migrate('down')).rejects.toThrow('collection records exist');
    expect((await invoices.findById(ids[3]))!.status).toBe(
      InvoiceStatus.ISSUED,
    );
  });
});
