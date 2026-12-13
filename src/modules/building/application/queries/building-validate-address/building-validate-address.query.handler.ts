import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { BUILDING_DI_TOKEN } from '../../../building.di-token';
import { GeocodedCoordinate, IGeocodingPort } from '../../ports/geocoding.port';
import { BuildingValidateAddressQuery } from './building-validate-address.query';

@QueryHandler(BuildingValidateAddressQuery)
export class BuildingValidateAddressQueryHandler implements IQueryHandler<
  BuildingValidateAddressQuery,
  GeocodedCoordinate
> {
  constructor(
    @Inject(BUILDING_DI_TOKEN.GEOCODING)
    private readonly geocoding: IGeocodingPort,
  ) {}

  execute(query: BuildingValidateAddressQuery): Promise<GeocodedCoordinate> {
    return this.geocoding.geocode({
      province: query.province,
      ward: query.ward,
      address: query.address,
    });
  }
}
