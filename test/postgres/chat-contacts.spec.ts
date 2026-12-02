import { DataSource } from 'typeorm';
import { SnakeNamingStrategy } from 'shared/infrastructure/database/snake-naming.strategy';
import { BuildingTypeormEntity } from 'modules/building/infrastructure/persistence/building.typeorm-entity';
import { RoomTypeormEntity } from 'modules/room/infrastructure/persistence/room.typeorm-entity';
import { ContractTypeormEntity } from 'modules/contract/infrastructure/persistence/contract.entity';
import { ContractMemberTypeormEntity } from 'modules/contract/infrastructure/persistence/contract-member.entity';
import { MatchRequestTypeormEntity } from 'modules/match-request/infrastructure/persistence/match-request.typeorm-entity';
import { memoryPostgres } from '../support/postgres-memory';
import { TypeOrmChatContactQuery } from 'modules/chat-contact/infrastructure/queries/typeorm-chat-contact.query';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

jest.mock('@nestjs/typeorm', () => ({
  InjectDataSource: () => () => undefined,
}));
jest.setTimeout(30000);

describe('Tenancy contact relationships on disposable PostgreSQL', () => {
  let db: Awaited<ReturnType<typeof memoryPostgres>>;
  let query: TypeOrmChatContactQuery;
  const landlord = generateUuid(),
    tenant = generateUuid(),
    roommate = generateUuid(),
    neighbor = generateUuid(),
    outsider = generateUuid(),
    matching = generateUuid(),
    matchingReverse = generateUuid(),
    departed = generateUuid(),
    future = generateUuid(),
    deleted = generateUuid();
  const building = generateUuid(),
    otherBuilding = generateUuid();
  const room = generateUuid(),
    neighborRoom = generateUuid(),
    otherRoom = generateUuid();
  const contract = generateUuid(),
    neighborContract = generateUuid(),
    otherContract = generateUuid();
  const unlinkedMemberId = generateUuid();
  beforeAll(async () => {
    db = await memoryPostgres([]);
    query = new TypeOrmChatContactQuery(db.source);
    // Minimal read-model fixture schema; production SQL itself is executed unchanged.
    await db.postgres.exec(`
      CREATE TABLE buildings(id uuid PRIMARY KEY, landlord_id uuid, is_deleted boolean DEFAULT false);
      CREATE TABLE rooms(id uuid PRIMARY KEY, building_id uuid, landlord_id uuid, is_deleted boolean DEFAULT false);
      CREATE TABLE contracts(id uuid PRIMARY KEY, room_id uuid, landlord_id uuid, status text, end_date date, is_deleted boolean DEFAULT false);
      CREATE TABLE contract_members(id uuid DEFAULT gen_random_uuid(), contract_id uuid, tenant_id uuid, joined_at date, left_at date, is_deleted boolean DEFAULT false);
      CREATE TABLE match_requests(id uuid DEFAULT gen_random_uuid(), requester_id uuid, target_id uuid, status text, is_deleted boolean DEFAULT false);
    `);
    await db.postgres.query(
      'INSERT INTO buildings(id,landlord_id) VALUES ($1,$2),($3,$4)',
      [building, landlord, otherBuilding, outsider],
    );
    for (const [r, b, l, c] of [
      [room, building, landlord, contract],
      [neighborRoom, building, landlord, neighborContract],
      [otherRoom, otherBuilding, outsider, otherContract],
    ]) {
      await db.postgres.query(
        'INSERT INTO rooms(id,building_id,landlord_id) VALUES ($1,$2,$3)',
        [r, b, l],
      );
      // Old end_date must not expire an active contract (P13-D105).
      await db.postgres.query(
        "INSERT INTO contracts(id,room_id,landlord_id,status,end_date) VALUES ($1,$2,$3,'active','2021-01-01')",
        [c, r, l],
      );
    }
    for (const [user, c, joined, left, removed] of [
      [tenant, contract, '2020-01-01', null, false],
      [roommate, contract, '2020-01-01', null, false],
      [neighbor, neighborContract, '2020-01-01', null, false],
      [outsider, otherContract, '2020-01-01', null, false],
      [departed, contract, '2020-01-01', '2020-02-01', false],
      [future, contract, '2099-01-01', null, false],
      [deleted, contract, '2020-01-01', null, true],
    ])
      await db.postgres.query(
        'INSERT INTO contract_members(contract_id,tenant_id,joined_at,left_at,is_deleted) VALUES ($1,$2,$3,$4,$5)',
        [c, user, joined, left, removed],
      );
    await db.postgres.query(
      "INSERT INTO contract_members(id,contract_id,tenant_id,joined_at) VALUES ($1,$2,NULL,'2020-01-01')",
      [unlinkedMemberId, contract],
    );
    for (const [requester, target, status, removed] of [
      [tenant, matching, 'accepted', false],
      [matchingReverse, tenant, 'accepted', false],
      [tenant, roommate, 'accepted', false],
      [tenant, outsider, 'pending', false],
      [tenant, deleted, 'accepted', true],
      [tenant, future, 'rejected', false],
      [tenant, departed, 'withdrawn', false],
    ])
      await db.postgres.query(
        'INSERT INTO match_requests(requester_id,target_id,status,is_deleted) VALUES ($1,$2,$3,$4)',
        [requester, target, status, removed],
      );
  });
  afterAll(async () => db?.close());

  it('combines landlord, same room/building and accepted matching in both directions, once per account', async () => {
    const ids = await query.findRelatedUserIds(tenant);
    expect(ids).toEqual(
      [landlord, roommate, neighbor, matching, matchingReverse].sort(),
    );
    expect(ids).not.toContain(unlinkedMemberId);
    expect(ids).not.toContain(tenant);
  });
  it('landlord sees active residents only in owned buildings', async () => {
    expect(await query.findRelatedUserIds(landlord)).toEqual(
      [tenant, roommate, neighbor].sort(),
    );
  });
  it('does not infer tenancy from representative on contract or an unlinked profile', async () => {
    expect(await query.findRelatedUserIds(unlinkedMemberId)).toEqual([]);
    expect(await query.findRelatedUserIds(departed)).toEqual([]);
  });
  it('executes correctly with production TypeORM entity metadata registered', async () => {
    const mapped = new DataSource({
      type: 'postgres',
      namingStrategy: new SnakeNamingStrategy(),
      entities: [
        BuildingTypeormEntity,
        RoomTypeormEntity,
        ContractTypeormEntity,
        ContractMemberTypeormEntity,
        MatchRequestTypeormEntity,
      ],
    });
    await (
      mapped as unknown as { buildMetadatas(): Promise<void> }
    ).buildMetadatas();
    Object.assign(mapped, {
      isInitialized: true,
      createQueryRunner: db.source.createQueryRunner.bind(db.source),
    });
    expect(
      await new TypeOrmChatContactQuery(mapped).findRelatedUserIds(tenant),
    ).toEqual([landlord, roommate, neighbor, matching, matchingReverse].sort());
  });

  it('includes joins today and excludes departures today using the existing UTC date boundary', async () => {
    await db.postgres.exec('BEGIN');
    try {
      await db.postgres.query(
        "UPDATE contract_members SET joined_at=(NOW() AT TIME ZONE 'UTC')::date WHERE tenant_id=$1",
        [future],
      );
      expect(await query.findRelatedUserIds(landlord)).toEqual(
        [tenant, roommate, neighbor, future].sort(),
      );
      await db.postgres.query(
        "UPDATE contract_members SET left_at=(NOW() AT TIME ZONE 'UTC')::date WHERE tenant_id=$1",
        [roommate],
      );
      expect(await query.findRelatedUserIds(landlord)).toEqual(
        [tenant, neighbor, future].sort(),
      );
    } finally {
      await db.postgres.exec('ROLLBACK');
    }
  });

  it('does not grant tenancy relationships when room/building ownership disagrees', async () => {
    await db.postgres.exec('BEGIN');
    try {
      await db.postgres.query(
        'UPDATE buildings SET landlord_id=$1 WHERE id=$2',
        [outsider, building],
      );
      expect(await query.findRelatedUserIds(landlord)).toEqual([]);
      expect(await query.findRelatedUserIds(tenant)).toEqual(
        [roommate, matching, matchingReverse].sort(),
      );
    } finally {
      await db.postgres.exec('ROLLBACK');
    }
  });

  it('filters soft-deleted contracts/rooms/buildings/members and inactive contracts', async () => {
    await db.postgres.query(
      "UPDATE contracts SET status='terminated' WHERE id=$1",
      [neighborContract],
    );
    expect(await query.findRelatedUserIds(landlord)).toEqual(
      [tenant, roommate].sort(),
    );
    await db.postgres.query('UPDATE rooms SET is_deleted=true WHERE id=$1', [
      room,
    ]);
    expect(await query.findRelatedUserIds(landlord)).toEqual([]);
    // Match history remains independent from tenancy.
    expect(await query.findRelatedUserIds(tenant)).toEqual(
      [roommate, matching, matchingReverse].sort(),
    );
    await db.postgres.query('UPDATE rooms SET is_deleted=false WHERE id=$1', [
      room,
    ]);
    await db.postgres.query(
      'UPDATE buildings SET is_deleted=true WHERE id=$1',
      [building],
    );
    expect(await query.findRelatedUserIds(landlord)).toEqual([]);
    await db.postgres.query(
      'UPDATE buildings SET is_deleted=false WHERE id=$1',
      [building],
    );
    await db.postgres.query(
      'UPDATE contracts SET is_deleted=true WHERE id=$1',
      [contract],
    );
    expect(await query.findRelatedUserIds(landlord)).toEqual([]);
  });
});
