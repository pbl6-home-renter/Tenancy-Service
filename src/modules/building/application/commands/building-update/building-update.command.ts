import { ICommand } from '@nestjs/cqrs';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

import { BuildingDetails } from '../../../domain/entities/building.props';

export class BuildingUpdateCommand implements ICommand {
  constructor(
    public readonly landlordId: Uuid,
    public readonly buildingId: Uuid,
    public readonly name?: string,
    public readonly province?: string,
    public readonly ward?: string,
    public readonly address?: string,
    public readonly details: BuildingDetails = {},
  ) {}
}
