import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { BuildingEntity } from '../../../domain/entities/building.entity';
import { BuildingStatus } from '../../../domain/enums/building-status.enum';
import { PublicBuildingListing } from '../../../infrastructure/services/public-building-listing.service';
import { PublicBuildingListResponseDto } from './public-building-list.response.dto';

@ApiSchema({ name: 'BuildingPublicDetailResponseDto' })
export class PublicBuildingDetailResponseDto extends PublicBuildingListResponseDto {
  @ApiProperty({ enum: [BuildingStatus.APPROVED] })
  status: BuildingStatus.APPROVED;

  static fromDomain(
    entity: BuildingEntity,
    listing?: PublicBuildingListing,
  ): PublicBuildingDetailResponseDto {
    return Object.assign(
      new PublicBuildingDetailResponseDto(),
      super.fromDomain(entity, listing),
      {
        status: BuildingStatus.APPROVED as const,
      },
    );
  }
}
