import { IQuery } from '@nestjs/cqrs';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

export class ContractRoomBuildingQuery implements IQuery {
  constructor(public readonly roomId: Uuid) {}
}
