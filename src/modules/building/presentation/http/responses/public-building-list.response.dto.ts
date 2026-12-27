import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { PublicBuildingListing } from '../../../infrastructure/services/public-building-listing.service';
import { BuildingEntity } from '../../../domain/entities/building.entity';

@ApiSchema({ name: 'BuildingPublicListResponseDto' })
export class PublicBuildingListResponseDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  province: string;

  @ApiProperty()
  ward: string;

  @ApiProperty()
  address: string;

  @ApiProperty({ minimum: 0 }) availableRoomCount: number;
  @ApiProperty({ type: Number, nullable: true }) minRentPrice: number | null;
  @ApiProperty({ type: String, format: 'uri', nullable: true }) coverUrl:
    string | null;
  @ApiProperty() latitude: number;
  @ApiProperty() longitude: number;

  static fromDomain(
    entity: BuildingEntity,
    listing?: PublicBuildingListing,
  ): PublicBuildingListResponseDto {
    const dto = new PublicBuildingListResponseDto();
    dto.id = entity.id;
    dto.name = entity.name;
    dto.province = entity.province;
    dto.ward = entity.ward;
    dto.address = entity.address;
    dto.latitude = entity.latitude.value;
    dto.longitude = entity.longitude.value;
    dto.availableRoomCount = listing?.availableRoomCount ?? 0;
    dto.minRentPrice = listing?.minRentPrice ?? null;
    dto.coverUrl = listing?.coverUrl ?? null;
    return dto;
  }
}
