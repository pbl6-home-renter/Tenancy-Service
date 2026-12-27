import { RevenueInvoiceReadAdapter } from 'modules/statistics/infrastructure/persistence/revenue-invoice-read.adapter';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';
import { memoryPostgres } from '../support/postgres-memory';

jest.setTimeout(30000);

describe('P15 production revenue SQL on disposable PostgreSQL', () => {
  let db: Awaited<ReturnType<typeof memoryPostgres>>;
  const landlord = generateUuid(),
    other = generateUuid();
  const building = generateUuid(),
    foreignBuilding = generateUuid();
  const room = generateUuid(),
    foreignRoom = generateUuid();
  const contract = generateUuid(),
    foreignContract = generateUuid();
  const tenant = generateUuid();
  const issued = generateUuid(),
    zeroReceipts = generateUuid(),
    foreignInvoice = generateUuid();
  beforeAll(async () => {
    db = await memoryPostgres([]);
    await db.postgres.exec(`
      CREATE TABLE buildings(id uuid PRIMARY KEY, landlord_id uuid, name text, is_deleted boolean DEFAULT false);
      CREATE TABLE rooms(id uuid PRIMARY KEY, building_id uuid, name text, is_deleted boolean DEFAULT false);
      CREATE TABLE contracts(id uuid PRIMARY KEY, room_id uuid, landlord_id uuid, is_deleted boolean DEFAULT false, tenant_id uuid, tenant_name text, tenant_phone text);
      CREATE TABLE invoices(id uuid PRIMARY KEY, contract_id uuid, code text, period text, total_amount numeric(14,0), status text, is_deleted boolean DEFAULT false, rent_amount numeric(14,4), issued_at timestamptz);
      CREATE TABLE billing_settings(building_id uuid, room_id uuid, landlord_id uuid, scope text, payment_due_day smallint, is_deleted boolean DEFAULT false, is_active boolean DEFAULT true);
      CREATE TABLE tenant_user_projections(user_id uuid PRIMARY KEY, phone text, is_deleted boolean DEFAULT false);
    `);
    for (const [b, owner, r, c] of [
      [building, landlord, room, contract],
      [foreignBuilding, other, foreignRoom, foreignContract],
    ]) {
      await db.postgres.query(
        'INSERT INTO buildings(id,landlord_id,name) VALUES ($1,$2,$3)',
        [b, owner, `B-${owner}`],
      );
      await db.postgres.query(
        'INSERT INTO rooms(id,building_id,name) VALUES ($1,$2,$3)',
        [r, b, 'P101'],
      );
      await db.postgres.query(
        'INSERT INTO contracts(id,room_id,landlord_id) VALUES ($1,$2,$3)',
        [c, r, owner],
      );
    }
    await db.postgres.query(
      "UPDATE contracts SET tenant_id = $1, tenant_name = 'Nguyen Van A' WHERE id = $2",
      [tenant, contract],
    );
    await db.postgres.query(
      "INSERT INTO tenant_user_projections(user_id, phone) VALUES ($1, '0901234567')",
      [tenant],
    );
    await db.postgres.query(
      "INSERT INTO billing_settings(building_id, room_id, landlord_id, scope, payment_due_day) VALUES ($1, $2, $3, 'room', 10), ($1, NULL, $3, 'building', 5)",
      [building, room, landlord],
    );
    const rows = [
      [issued, contract, '2026-11', 'issued', false],
      [zeroReceipts, contract, '2026-12', 'issued', false],
      [foreignInvoice, foreignContract, '2026-11', 'issued', false],
      ...['pending', 'void', 'paid'].map((status) => [
        generateUuid(),
        contract,
        '2026-11',
        status,
        false,
      ]),
      [generateUuid(), contract, '2026-11', 'issued', true],
      [generateUuid(), contract, '2026-09', 'issued', false],
    ];
    for (const [id, c, period, status, deleted] of rows) {
      await db.postgres.query(
        "INSERT INTO invoices VALUES ($1,$2,$3,$4,2000000,$5,$6,1500000.1250,'2026-11-01T02:00:00Z')",
        [id, c, `INV-${id}`, period, status, deleted],
      );
    }
  });
  afterAll(async () => db?.close());

  it('isolates owners and issued states, filters periods/building and retains historical soft-deleted parents', async () => {
    const reader = new RevenueInvoiceReadAdapter(db.source);
    expect(await reader.ownsBuilding(building, landlord)).toBe(true);
    expect(await reader.ownsBuilding(foreignBuilding, landlord)).toBe(false);
    expect(await reader.ownsBuilding(generateUuid(), landlord)).toBe(false);
    const rows = await reader.findIssued(landlord, '2026-11', '2026-12');
    expect(rows.map((row) => row.invoiceId).sort()).toEqual(
      [issued, zeroReceipts].sort(),
    );
    expect(rows[0]).toMatchObject({
      totalAmount: '2000000',
      rentAmount: '1500000.1250',
      issuedAt: new Date('2026-11-01T02:00:00Z'),
      dueDate: '2026-11-10',
      tenantName: 'Nguyen Van A',
      tenantPhone: '0901234567',
    });
    expect(
      await reader.findIssued(landlord, '2026-11', '2026-12', foreignBuilding),
    ).toEqual([]);
    await db.postgres.exec(
      "UPDATE billing_settings SET is_active=false WHERE scope='room'",
    );
    expect(
      await reader.findIssued(landlord, '2026-11', '2026-11'),
    ).toMatchObject([{ dueDate: '2026-11-05' }]);
    await db.postgres.exec(
      "UPDATE billing_settings SET is_deleted=true WHERE scope='building'",
    );
    expect(
      await reader.findIssued(landlord, '2026-11', '2026-11'),
    ).toMatchObject([{ dueDate: null }]);
    await db.postgres.exec(
      'UPDATE rooms SET is_deleted=true; UPDATE contracts SET is_deleted=true; UPDATE buildings SET is_deleted=true',
    );
    expect(
      await reader.findIssued(landlord, '2026-11', '2026-11', building),
    ).toHaveLength(1);
  });
});
