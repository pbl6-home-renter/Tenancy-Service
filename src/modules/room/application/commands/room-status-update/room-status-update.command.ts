import { ICommand } from '@nestjs/cqrs';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { RoomStatus } from '../../../domain/enums/room-status.enum';

export class RoomStatusUpdateCommand implements ICommand {
  constructor(
    public readonly roomId: Uuid,
    public readonly landlordId: Uuid,
    public readonly status: RoomStatus,
  ) {}
}
