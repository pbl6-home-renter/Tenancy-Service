import { Uuid } from 'shared/domain/value-objects/uuid.vo';

export class BuildingResubmitCommand {
  constructor(
    public readonly landlordId: Uuid,
    public readonly buildingId: Uuid,
  ) {}
}
