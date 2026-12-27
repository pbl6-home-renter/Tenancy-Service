import { BUILDING_DI_TOKEN } from 'modules/building/building.di-token';
import { BuildingRepository } from 'modules/building/domain/repositories/building.repository';
import { BuildingNotOwnedException } from 'modules/building/domain/exceptions/building-not-owned.exception';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { PaginatedResult } from 'shared/application/pagination/paginated-result';
import { MeterReadingPageQueryPort } from '../../ports/meter-reading-page-query.port';
import { MeterReadingEntity } from '../../../domain/entities/meter-reading.entity';
import { METER_READING_DI_TOKEN } from '../../../meter-reading.di-token';
import { MeterReadingListQuery } from './meter-reading-list.query';

@QueryHandler(MeterReadingListQuery)
export class MeterReadingListQueryHandler implements IQueryHandler<
  MeterReadingListQuery,
  PaginatedResult<MeterReadingEntity>
> {
  constructor(
    @Inject(METER_READING_DI_TOKEN.PAGE_QUERY)
    private readonly readings: MeterReadingPageQueryPort,
    @Inject(BUILDING_DI_TOKEN.REPOSITORY)
    private readonly buildings: BuildingRepository,
  ) {}

  async execute(
    query: MeterReadingListQuery,
  ): Promise<PaginatedResult<MeterReadingEntity>> {
    const buildingId = query.options.filter?.buildingId;
    if (
      buildingId &&
      (await this.buildings.findById(buildingId))?.landlordId !==
        query.landlordId
    ) {
      throw new BuildingNotOwnedException(buildingId, query.landlordId);
    }
    return this.readings.findPage(query.landlordId, query.options);
  }
}
