import { ApiProperty } from '@nestjs/swagger';
import { Room } from '../../../domain/entities/room.entity';
import { RoomStatus } from '../../../domain/enums/room-status.enum';

export class RoomStatusUpdateResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: RoomStatus, example: RoomStatus.MAINTENANCE })
  status: RoomStatus;

  static fromDomain(room: Room): RoomStatusUpdateResponseDto {
    const response = new RoomStatusUpdateResponseDto();
    response.id = room.id;
    response.status = room.status;
    return response;
  }
}
