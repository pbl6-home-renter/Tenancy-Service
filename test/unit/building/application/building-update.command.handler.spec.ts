import { BuildingUpdateCommand } from 'modules/building/application/commands/building-update/building-update.command';
import { BuildingUpdateCommandHandler } from 'modules/building/application/commands/building-update/building-update.command.handler';
import { BuildingEntity } from 'modules/building/domain/entities/building.entity';
import { ApprovedBuildingLockedException } from 'modules/building/domain/exceptions/approved-building-locked.exception';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

describe('BuildingUpdateCommandHandler', () => {
  const landlordId = generateUuid();
  const buildingRepository = {
    findByIdForUpdate: jest.fn(),
    save: jest.fn(),
  };
  const geocoding = {
    geocode: jest.fn(),
  };
  const unitOfWork = {
    run: jest.fn(
      async (work: (context: { kind: 'transaction' }) => Promise<unknown>) =>
        work({ kind: 'transaction' }),
    ),
  };
  const outboxRepository = {
    append: jest.fn(),
  };
  const handler = new BuildingUpdateCommandHandler(
    buildingRepository as never,
    geocoding,
    unitOfWork as never,
    outboxRepository as never,
  );

  function createPendingBuilding(): BuildingEntity {
    const building = BuildingEntity.create({
      landlordId,
      name: 'Old Name',
      province: 'Thành phố Đà Nẵng',
      ward: 'Phường Hải Châu',
      address: '12 Nguyễn Văn Linh',
      latitude: 16.060512,
      longitude: 108.221401,
    });
    building.pullDomainEvents();
    return building;
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('updates province and ward and re-geocodes using merged address fields', async () => {
    const building = createPendingBuilding();
    buildingRepository.findByIdForUpdate.mockResolvedValueOnce(building);
    geocoding.geocode.mockResolvedValueOnce({
      latitude: 10.776889,
      longitude: 106.700806,
    });

    const updated = await handler.execute(
      new BuildingUpdateCommand(
        landlordId,
        building.id,
        'New Name',
        'Thành phố Hồ Chí Minh',
        'Phường Bến Nghé',
        '123 Lê Lợi',
      ),
    );

    expect(geocoding.geocode).toHaveBeenCalledWith({
      address: '123 Lê Lợi',
      ward: 'Phường Bến Nghé',
      province: 'Thành phố Hồ Chí Minh',
    });
    expect(updated.name).toBe('New Name');
    expect(updated.province).toBe('Thành phố Hồ Chí Minh');
    expect(updated.ward).toBe('Phường Bến Nghé');
    expect(updated.address).toBe('123 Lê Lợi');
    expect(updated.latitude.value).toBe(10.776889);
    expect(updated.longitude.value).toBe(106.700806);
    expect(buildingRepository.save).toHaveBeenCalledTimes(1);
    expect(outboxRepository.append).toHaveBeenCalledTimes(1);
  });

  it('re-geocodes with existing address when only ward changes', async () => {
    const building = createPendingBuilding();
    buildingRepository.findByIdForUpdate.mockResolvedValueOnce(building);
    geocoding.geocode.mockResolvedValueOnce({
      latitude: 16.071234,
      longitude: 108.211234,
    });

    const updated = await handler.execute(
      new BuildingUpdateCommand(
        landlordId,
        building.id,
        undefined,
        undefined,
        'Phường Thanh Khê',
        undefined,
      ),
    );

    expect(geocoding.geocode).toHaveBeenCalledWith({
      address: '12 Nguyễn Văn Linh',
      ward: 'Phường Thanh Khê',
      province: 'Thành phố Đà Nẵng',
    });
    expect(updated.ward).toBe('Phường Thanh Khê');
    expect(updated.province).toBe('Thành phố Đà Nẵng');
  });

  it('skips geocoding when only name is updated', async () => {
    const building = createPendingBuilding();
    buildingRepository.findByIdForUpdate.mockResolvedValueOnce(building);

    const updated = await handler.execute(
      new BuildingUpdateCommand(landlordId, building.id, 'Renamed Only'),
    );

    expect(geocoding.geocode).not.toHaveBeenCalled();
    expect(updated.name).toBe('Renamed Only');
    expect(buildingRepository.save).toHaveBeenCalledTimes(1);
  });

  it('rejects updating an approved building before geocoding', async () => {
    const building = createPendingBuilding();
    building.approve(generateUuid());
    building.pullDomainEvents();
    buildingRepository.findByIdForUpdate.mockResolvedValueOnce(building);

    await expect(
      handler.execute(
        new BuildingUpdateCommand(
          landlordId,
          building.id,
          undefined,
          'Thành phố Hà Nội',
          'Phường Ba Đình',
          undefined,
        ),
      ),
    ).rejects.toBeInstanceOf(ApprovedBuildingLockedException);

    expect(geocoding.geocode).not.toHaveBeenCalled();
    expect(buildingRepository.save).not.toHaveBeenCalled();
  });
});
