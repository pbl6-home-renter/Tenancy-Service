import { ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';
import {
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { BuildingUpdateCommand } from '../../../application/commands/building-update/building-update.command';

@ApiSchema({ name: 'BuildingUpdateRequestDto' })
export class UpdateBuildingRequest {
  @ApiPropertyOptional({ minLength: 1, maxLength: 254 })
  @ValidateIf((_request, value) => value !== undefined)
  @IsString()
  @Length(1, 254)
  name?: string;

  @ApiPropertyOptional({ minLength: 1, maxLength: 100 })
  @ValidateIf((_request, value) => value !== undefined)
  @IsString()
  @Length(1, 100)
  province?: string;

  @ApiPropertyOptional({ minLength: 1, maxLength: 100 })
  @ValidateIf((_request, value) => value !== undefined)
  @IsString()
  @Length(1, 100)
  ward?: string;

  @ApiPropertyOptional({ minLength: 1, maxLength: 254 })
  @ValidateIf((_request, value) => value !== undefined)
  @IsString()
  @Length(1, 254)
  address?: string;

  @ApiPropertyOptional({ type: Object, nullable: true })
  @IsOptional()
  @IsObject()
  amenities?: Record<string, unknown> | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  totalFloors?: number | null;

  static toCommand(
    request: UpdateBuildingRequest,
    buildingId: Uuid,
    landlordId: Uuid,
  ): BuildingUpdateCommand {
    return new BuildingUpdateCommand(
      landlordId,
      buildingId,
      request.name,
      request.province,
      request.ward,
      request.address,
      {
        amenities: request.amenities,
        description: request.description,
        totalFloors: request.totalFloors,
      },
    );
  }
}
