import { AddInvoiceIssuedTenantSnapshot1796051033583 } from 'database/migrations/1796051033583-AddInvoiceIssuedTenantSnapshot';
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { DataSource } from 'typeorm';
import { CreateInvoicesTable1793867200921 } from 'database/migrations/1793867200921-CreateInvoicesTable';
import { AddInvoicePaid1796000000000 } from 'database/migrations/1796000000000-AddInvoicePaid';
import { BuildingTypeormEntity } from 'modules/building/infrastructure/persistence/building.typeorm-entity';
import { RoomTypeormEntity } from 'modules/room/infrastructure/persistence/room.typeorm-entity';
import { ContractTypeormEntity } from 'modules/contract/infrastructure/persistence/contract.entity';
import { ContractMemberTypeormEntity } from 'modules/contract/infrastructure/persistence/contract-member.entity';
import { TypeOrmContractRepository } from 'modules/contract/infrastructure/persistence/contract.repository';
import { InvoiceTypeormEntity } from 'modules/invoice/infrastructure/persistence/invoice.typeorm-entity';
import { TypeOrmInvoiceRepository } from 'modules/invoice/infrastructure/persistence/invoice.repository';
import { InvoiceMarkPaidCommand } from 'modules/invoice/application/commands/invoice-mark-paid/invoice-mark-paid.command';
import { InvoiceMarkPaidCommandHandler } from 'modules/invoice/application/commands/invoice-mark-paid/invoice-mark-paid.command.handler';
import { InvoiceOwnershipService } from 'modules/invoice/application/services/invoice-ownership.service';
import { InvoicePersistenceService } from 'modules/invoice/application/services/invoice-persistence.service';
import { InvoiceEntity } from 'modules/invoice/domain/entities/invoice.entity';
import { OutboxTypeormEntity } from 'modules/outbox/infrastructure/persistence/outbox.typeorm-entity';
import { TypeOrmOutboxRepository } from 'modules/outbox/infrastructure/persistence/outbox.repository';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';
import { SnakeNamingStrategy } from 'shared/infrastructure/database/snake-naming.strategy';
import { TypeOrmUnitOfWork } from 'shared/infrastructure/database/transaction/typeorm-unit-of-work';

/** Real multi-connection test. Requires a fresh, disposable local database; never reads .env. */
async function main() {
  const url = process.env.P13_INVOICE_TEST_DATABASE_URL;
  assert.ok(
    url,
    'Set P13_INVOICE_TEST_DATABASE_URL to a fresh local test database',
  );
  const target = new URL(url);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(target.hostname));
  assert.equal(target.pathname, '/p13_07_invoice_smoke');
  const applicationName = 'p13_invoice_concurrency_smoke';
  const source = new DataSource({
    type: 'postgres',
    url,
    ssl: false,
    namingStrategy: new SnakeNamingStrategy(),
    entities: [
      BuildingTypeormEntity,
      RoomTypeormEntity,
      ContractTypeormEntity,
      ContractMemberTypeormEntity,
      InvoiceTypeormEntity,
      OutboxTypeormEntity,
    ],
    migrations: [CreateInvoicesTable1793867200921],
    extra: { max: 6, application_name: applicationName },
  });
  await source.initialize();
  try {
    const [existing] = await source.query(
      "SELECT to_regclass('public.invoices') AS table_name",
    );
    assert.equal(existing.table_name, null, 'Use a fresh disposable database');
    source.getMetadata(InvoiceTypeormEntity).synchronize = false;
    await source.synchronize(); // Current supporting tables; invoice DDL comes from actual migrations.
    await source.runMigrations({ transaction: 'all' });
    const landlordId = generateUuid(),
      tenantId = generateUuid();
    const buildingId = generateUuid(),
      roomId = generateUuid(),
      contractId = generateUuid(),
      invoiceId = generateUuid();
    await source.query(
      `INSERT INTO buildings(id,landlord_id,name,address,ward,province,latitude,longitude,status)
      VALUES ($1,$2,'Building','Street','Ward','Province',16,108,'approved')`,
      [buildingId, landlordId],
    );
    await source.query(
      `INSERT INTO rooms(id,landlord_id,building_id,name,rent_price,deposit_amount,status)
      VALUES ($1,$2,$3,'101',100,0,'occupied')`,
      [roomId, landlordId, buildingId],
    );
    await source.query(
      `INSERT INTO contracts(id,room_id,landlord_id,tenant_id,tenant_name,tenant_phone,status,rent_price,deposit_amount,start_date,end_date)
      VALUES ($1,$2,$3,$4,'Tenant','0912345678','active',100,0,'2026-01-01','2026-12-31')`,
      [contractId, roomId, landlordId, tenantId],
    );
    await source.query(
      `INSERT INTO invoices(id,contract_id,code,period,rent_amount,total_amount,status,issued_at)
      VALUES ($1,$2,'INV-202611-ABCD','2026-11',100,100,'issued','2026-11-01T00:00:00Z')`,
      [invoiceId, contractId],
    );
    const rows = () => source.query('SELECT * FROM invoices ORDER BY id');
    const before = await rows();
    source.migrations.push(new AddInvoicePaid1796000000000());
    await source.runMigrations({ transaction: 'all' });
    assert.deepEqual(
      await rows(),
      before.map((row: Record<string, unknown>) => ({
        ...row,
        paid_at: null,
        paid_by: null,
      })),
    );
    await source.undoLastMigration({ transaction: 'all' });
    assert.deepEqual(await rows(), before);
    await source.runMigrations({ transaction: 'all' });
    console.log(
      'PostgreSQL migration up/down/up: passed; legacy invoice preserved',
    );

    await new AddInvoiceIssuedTenantSnapshot1796051033583().up(
      source.createQueryRunner(),
    );
    const invoices = new TypeOrmInvoiceRepository(
      source.getRepository(InvoiceTypeormEntity),
    );
    const outbox = new TypeOrmOutboxRepository(
      source.getRepository(OutboxTypeormEntity),
    );
    const contracts = new TypeOrmContractRepository(
      source.getRepository(ContractTypeormEntity),
    );
    let firstLocked!: () => void, resumeFirst!: () => void;
    const locked = new Promise<void>((resolve) => {
      firstLocked = resolve;
    });
    const resume = new Promise<void>((resolve) => {
      resumeFirst = resolve;
    });
    let saves = 0;
    class GatedPersistence extends InvoicePersistenceService {
      override async saveWithEvents(
        invoice: InvoiceEntity,
        context: TransactionContext,
      ): Promise<void> {
        saves++;
        assert.equal(saves, 1, 'Only one concurrent caller may save');
        firstLocked();
        await resume;
        return super.saveWithEvents(invoice, context);
      }
    }
    const handler = new InvoiceMarkPaidCommandHandler(
      invoices,
      new TypeOrmUnitOfWork(source),
      new InvoiceOwnershipService(contracts),
      new GatedPersistence(invoices, outbox),
    );
    const command = new InvoiceMarkPaidCommand(invoiceId, landlordId);
    const first = handler.execute(command);
    const reachedLock = Promise.race([
      locked,
      first.then(() => {
        throw new Error('First transaction committed before barrier');
      }),
    ]);
    await reachedLock;
    const second = handler.execute(command);
    // Attach rejection handling immediately while querying the lock wait from a third connection.
    const concurrent = Promise.all([first, second]);
    void concurrent.catch(() => undefined);
    let observedLockWait = false;
    try {
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        const [waiting] = await source.query(
          `SELECT count(*)::int AS count FROM pg_stat_activity
          WHERE application_name=$1 AND wait_event_type='Lock' AND query LIKE '%FOR UPDATE%'`,
          [applicationName],
        );
        if (waiting.count > 0) {
          observedLockWait = true;
          break;
        }
        await delay(20);
      }
    } finally {
      resumeFirst();
    }
    const [a, b] = await concurrent;
    assert.ok(
      observedLockWait,
      'Second connection must actually wait on the invoice row lock',
    );
    assert.equal(saves, 1);
    assert.equal(a.status, 'paid');
    assert.equal(b.status, 'paid');
    assert.deepEqual(a.paidAt, b.paidAt);
    assert.equal(a.paidBy, landlordId);
    assert.equal(b.paidBy, landlordId);
    assert.deepEqual(a.updatedAt, b.updatedAt);
    const collected = await rows();
    await handler.execute(command);
    assert.deepEqual(await rows(), collected);
    const events = await source.query(
      'SELECT event_type FROM outbox_messages WHERE aggregate_id=$1',
      [invoiceId],
    );
    assert.deepEqual(events, [{ event_type: 'invoice.marked-paid' }]);
    console.log(
      'PostgreSQL concurrency: observed row-lock wait; both calls return same paid metadata; exactly one save/event',
    );
    await source.query('UPDATE invoices SET is_deleted=true WHERE id=$1', [
      invoiceId,
    ]);
    const audit = await rows();
    await assert.rejects(
      source.undoLastMigration({ transaction: 'all' }),
      /collection records exist/,
    );
    assert.deepEqual(await rows(), audit);
    console.log(
      'PostgreSQL rollback refusal: passed, including soft-deleted collection evidence',
    );
  } finally {
    await source.destroy();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
