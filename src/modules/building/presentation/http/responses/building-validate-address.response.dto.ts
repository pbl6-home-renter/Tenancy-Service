import { ApiProperty } from '@nestjs/swagger';
import { GeocodedCoordinate } from '../../../application/ports/geocoding.port';

export class BuildingValidateAddressResponseDto {
  @ApiProperty({ example: true })
  valid: boolean;

  @ApiProperty({ example: 16.060512 })
  latitude: number;

  @ApiProperty({ example: 108.221401 })
  longitude: number;

  static fromCoordinate(
    coordinate: GeocodedCoordinate,
  ): BuildingValidateAddressResponseDto {
    const dto = new BuildingValidateAddressResponseDto();
    dto.valid = true;
    dto.latitude = coordinate.latitude;
    dto.longitude = coordinate.longitude;
    return dto;
  }
}
