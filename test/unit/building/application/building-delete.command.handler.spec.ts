import { BuildingDeleteCommand } from 'modules/building/application/commands/building-delete/building-delete.command';
import { BuildingDeleteCommandHandler } from 'modules/building/application/commands/building-delete/building-delete.command.handler';
import { BuildingDeletionPort } from 'modules/building/application/ports/building-deletion.port';
import { BuildingEntity } from 'modules/building/domain/entities/building.entity';
import { BuildingHasActiveContractException } from 'modules/building/domain/exceptions/building-has-active-contract.exception';
import { BuildingNotFoundException } from 'modules/building/domain/exceptions/building-not-found.exception';
import { BuildingNotOwnedException } from 'modules/building/domain/exceptions/building-not-owned.exception';
import { BuildingRepository } from 'modules/building/domain/repositories/building.repository';
import { OutboxRepository } from 'modules/outbox/domain/repositories/outbox.repository';
import { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';

function setup(options: {
  building: BuildingEntity | null;
  hasActive: boolean;
}) {
  const context: TransactionContext = { kind: 'transaction' };
  const buildingRepository = {
    findByIdForUpdate: jest.fn(async () => options.building),
    save: jest.fn(async () => undefined),
  };
  const outboxRepository = { append: jest.fn(async () => undefined) };
  const buildingDeletion: BuildingDeletionPort = {
    hasActiveContract: jest.fn(
      async (_id: Uuid, passed?: TransactionContext) => {
        expect(passed).toBe(context);
        return options.hasActive;
      },
    ),
    softDeleteRoomsAndDraftContracts: jest.fn(
      async (_id: Uuid, passed: TransactionContext) => {
        expect(passed).toBe(context);
      },
    ),
  };
  const unitOfWork = {
    run: jest.fn(async (work: (ctx: TransactionContext) => Promise<unknown>) =>
      work(context),
    ),
  };
  const handler = new BuildingDeleteCommandHandler(
    buildingRepository as unknown as BuildingRepository,
    unitOfWork as unknown as IUnitOfWork,
    outboxRepository as unknown as OutboxRepository,
    buildingDeletion,
  );
  return { handler, buildingRepository, outboxRepository, buildingDeletion };
}

function createBuilding(landlordId: Uuid) {
  return BuildingEntity.create({
    landlordId,
    name: 'Nha tro Hoa Khanh',
    province: 'Da Nang',
    ward: 'Hoa Khanh Bac',
    address: '123 Nguyen Luong Bang',
    latitude: 16.0738,
    longitude: 108.1499,
  });
}

describe('BuildingDeleteCommandHandler', () => {
  it('rejects deleting a building with an active contract without saving or cleaning up rooms', async () => {
    const landlordId = generateUuid();
    const building = createBuilding(landlordId);
    const { handler, buildingRepository, outboxRepository, buildingDeletion } =
      setup({ building, hasActive: true });

    await expect(
      handler.execute(new BuildingDeleteCommand(landlordId, building.id)),
    ).rejects.toBeInstanceOf(BuildingHasActiveContractException);
    expect(building.isDeleted).toBe(false);
    expect(
      buildingDeletion.softDeleteRoomsAndDraftContracts,
    ).not.toHaveBeenCalled();
    expect(buildingRepository.save).not.toHaveBeenCalled();
    expect(outboxRepository.append).not.toHaveBeenCalled();
  });

  it('soft-deletes rooms, draft contracts, and the building when there is no active contract', async () => {
    const landlordId = generateUuid();
    const building = createBuilding(landlordId);
    building.pullDomainEvents();
    const { handler, buildingRepository, outboxRepository, buildingDeletion } =
      setup({ building, hasActive: false });

    await handler.execute(new BuildingDeleteCommand(landlordId, building.id));

    expect(
      buildingDeletion.softDeleteRoomsAndDraftContracts,
    ).toHaveBeenCalledWith(building.id, expect.anything());
    expect(building.isDeleted).toBe(true);
    expect(buildingRepository.save).toHaveBeenCalledTimes(1);
    expect(outboxRepository.append).toHaveBeenCalledTimes(1);
  });

  it('returns 403 for a non-owner before checking active contracts', async () => {
    const building = createBuilding(generateUuid());
    const { handler, buildingDeletion } = setup({ building, hasActive: true });

    await expect(
      handler.execute(new BuildingDeleteCommand(generateUuid(), building.id)),
    ).rejects.toBeInstanceOf(BuildingNotOwnedException);
    expect(buildingDeletion.hasActiveContract).not.toHaveBeenCalled();
  });

  it('returns 404 when the building does not exist', async () => {
    const { handler } = setup({ building: null, hasActive: false });

    await expect(
      handler.execute(
        new BuildingDeleteCommand(generateUuid(), generateUuid()),
      ),
    ).rejects.toBeInstanceOf(BuildingNotFoundException);
  });
});
