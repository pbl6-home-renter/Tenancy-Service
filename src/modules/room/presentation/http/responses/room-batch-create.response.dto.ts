import { ApiProperty } from '@nestjs/swagger';
import { RoomCreateResponseDto } from './room-create.response.dto';

class RoomBatchCreateItemResponseDto {
  @ApiProperty({ minimum: 0 }) index: number;
  @ApiProperty({ type: RoomCreateResponseDto, nullable: true })
  room: RoomCreateResponseDto | null;
  @ApiProperty({ type: String, nullable: true }) errorCode: string | null;
}

export class RoomBatchCreateResponseDto {
  @ApiProperty({ type: [RoomBatchCreateItemResponseDto] })
  items: RoomBatchCreateItemResponseDto[];
}
