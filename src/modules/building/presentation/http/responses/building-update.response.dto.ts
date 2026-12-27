import { ApiProperty } from '@nestjs/swagger';
import { BuildingEntity } from '../../../domain/entities/building.entity';
import { BuildingStatus } from '../../../domain/enums/building-status.enum';

export class BuildingUpdateResponseDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: string;

  @ApiProperty({ minLength: 1, maxLength: 254 })
  name: string;

  @ApiProperty({ minLength: 1, maxLength: 100 })
  province: string;

  @ApiProperty({ minLength: 1, maxLength: 100 })
  ward: string;

  @ApiProperty({ minLength: 1, maxLength: 254 })
  address: string;

  @ApiProperty({ enum: BuildingStatus })
  status: BuildingStatus;

  @ApiProperty({ type: Object, nullable: true })
  amenities: Record<string, unknown> | null;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ type: Number, nullable: true })
  totalFloors: number | null;

  static fromDomain(entity: BuildingEntity): BuildingUpdateResponseDto {
    const dto = new BuildingUpdateResponseDto();
    dto.id = entity.id;
    dto.name = entity.name;
    dto.province = entity.province;
    dto.ward = entity.ward;
    dto.address = entity.address;
    dto.status = entity.status;
    dto.amenities = entity.amenities;
    dto.description = entity.description;
    dto.totalFloors = entity.totalFloors;
    return dto;
  }
}
