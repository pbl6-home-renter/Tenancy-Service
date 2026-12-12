import { BuildingDeleteCommand } from 'modules/building/application/commands/building-delete/building-delete.command';
import { BuildingDeleteCommandHandler } from 'modules/building/application/commands/building-delete/building-delete.command.handler';
import { BuildingRepository } from 'modules/building/domain/repositories/building.repository';
import { BuildingEntity } from 'modules/building/domain/entities/building.entity';
import { OutboxRepository } from 'modules/outbox/domain/repositories/outbox.repository';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';
import { createLinkDependencies } from '../../contract/support/contract-link.fixture';

function setup() {
  const deps = createLinkDependencies();
  const building = BuildingEntity.create({
    landlordId: generateUuid(),
    name: 'E2E BLD08',
    province: 'Da Nang',
    ward: 'Hai Chau',
    address: '1 River Road',
    latitude: 16,
    longitude: 108,
  });
  building.pullDomainEvents();
  const buildings = {
    findByIdForUpdate: jest.fn<Promise<BuildingEntity | null>, unknown[]>(
      async () => building,
    ),
    save: jest.fn(async () => undefined),
  };
  const checker = { hasActiveContract: jest.fn(async () => false) };
  const drafts = { softDeleteDrafts: jest.fn(async () => undefined) };
  const handler = new BuildingDeleteCommandHandler(
    buildings as unknown as BuildingRepository,
    deps.unitOfWork,
    deps.outbox as unknown as OutboxRepository,
    checker,
    drafts,
  );
  return {
    ...deps,
    building,
    buildings,
    checker,
    drafts,
    handler,
    command: new BuildingDeleteCommand(building.landlordId, building.id),
  };
}

describe('BuildingDeleteCommandHandler', () => {
  it('returns 409 BUILDING_HAS_ACTIVE_CONTRACT with no mutation or outbox event', async () => {
    const s = setup();
    s.checker.hasActiveContract.mockResolvedValue(true);
    await expect(s.handler.execute(s.command)).rejects.toMatchObject({
      statusCode: 409,
      code: 'BUILDING_HAS_ACTIVE_CONTRACT',
    });
    expect(s.building.isDeleted).toBe(false);
    expect(s.buildings.save).not.toHaveBeenCalled();
    expect(s.outbox.append).not.toHaveBeenCalled();
    expect(s.drafts.softDeleteDrafts).not.toHaveBeenCalled();
    expect(s.checker.hasActiveContract).toHaveBeenCalledWith(
      s.building.id,
      s.context,
    );
    expect(
      s.buildings.findByIdForUpdate.mock.invocationCallOrder[0],
    ).toBeLessThan(s.checker.hasActiveContract.mock.invocationCallOrder[0]);
  });

  it('soft deletes a building without blocking contracts and appends building.deleted in the transaction', async () => {
    const s = setup();
    await s.handler.execute(s.command);
    expect(s.building.isDeleted).toBe(true);
    expect(s.drafts.softDeleteDrafts).toHaveBeenCalledWith(
      s.building.id,
      s.context,
    );
    expect(s.buildings.save).toHaveBeenCalledWith(s.building, s.context);
    expect(s.outbox.append).toHaveBeenCalledWith(
      [expect.objectContaining({ eventType: 'building.deleted' })],
      s.context,
    );
  });

  it('aborts deletion when cascading draft deletion fails', async () => {
    const s = setup();
    s.drafts.softDeleteDrafts.mockRejectedValue(new Error('cascade failed'));
    await expect(s.handler.execute(s.command)).rejects.toThrow(
      'cascade failed',
    );
    expect(s.building.isDeleted).toBe(false);
    expect(s.buildings.save).not.toHaveBeenCalled();
    expect(s.outbox.append).not.toHaveBeenCalled();
  });

  it.each(['missing', 'forbidden'])(
    'rejects %s buildings before checking contracts',
    async (failure) => {
      const s = setup();
      if (failure === 'missing')
        s.buildings.findByIdForUpdate.mockResolvedValue(null);
      const command =
        failure === 'forbidden'
          ? new BuildingDeleteCommand(generateUuid(), s.building.id)
          : s.command;
      await expect(s.handler.execute(command)).rejects.toMatchObject({
        statusCode: failure === 'missing' ? 404 : 403,
      });
      expect(s.checker.hasActiveContract).not.toHaveBeenCalled();
      expect(s.drafts.softDeleteDrafts).not.toHaveBeenCalled();
      expect(s.buildings.save).not.toHaveBeenCalled();
      expect(s.outbox.append).not.toHaveBeenCalled();
    },
  );
});
