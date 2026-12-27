import { ApiProperty } from '@nestjs/swagger';

import { BuildingEntity } from '../../../domain/entities/building.entity';
import { BuildingStatus } from '../../../domain/enums/building-status.enum';

export class BuildingResubmitResponseDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: string;

  @ApiProperty({ enum: [BuildingStatus.PENDING] })
  status: BuildingStatus.PENDING;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;

  static fromDomain(entity: BuildingEntity): BuildingResubmitResponseDto {
    const dto = new BuildingResubmitResponseDto();
    dto.id = entity.id;
    dto.status = BuildingStatus.PENDING;
    dto.updatedAt = entity.updatedAt;
    return dto;
  }
}
