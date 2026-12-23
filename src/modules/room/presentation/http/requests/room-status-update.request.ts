import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { RoomStatusUpdateCommand } from '../../../application/commands/room-status-update/room-status-update.command';
import { RoomStatus } from '../../../domain/enums/room-status.enum';

const MANUAL_ROOM_STATUSES = [
  RoomStatus.AVAILABLE,
  RoomStatus.MAINTENANCE,
] as const;

export class RoomStatusUpdateRequest {
  @ApiProperty({
    enum: MANUAL_ROOM_STATUSES,
    example: RoomStatus.MAINTENANCE,
  })
  @IsIn(MANUAL_ROOM_STATUSES)
  status: RoomStatus;

  static toCommand(
    request: RoomStatusUpdateRequest,
    roomId: Uuid,
    landlordId: Uuid,
  ): RoomStatusUpdateCommand {
    return new RoomStatusUpdateCommand(roomId, landlordId, request.status);
  }
}
