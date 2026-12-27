import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { IsUuid } from 'shared/presentation/validators/is-uuid.decorator';
import { RevenuePeriodRange } from '../../../domain/value-objects/revenue-period-range.vo';
import {
  REVENUE_DEBT_SCOPES,
  RevenueDebtScope,
  RevenueStatisticsGetQuery,
} from '../../../application/queries/revenue-statistics-get/revenue-statistics-get.query';

export class RevenueStatisticsGetRequestDto {
  @ApiPropertyOptional({
    pattern: RevenuePeriodRange.PATTERN.source,
    example: '2026-06',
  })
  @IsOptional()
  @IsString()
  @Matches(RevenuePeriodRange.PATTERN)
  from?: string;

  @ApiPropertyOptional({
    pattern: RevenuePeriodRange.PATTERN.source,
    example: '2026-11',
  })
  @IsOptional()
  @IsString()
  @Matches(RevenuePeriodRange.PATTERN)
  to?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUuid()
  buildingId?: Uuid;

  @ApiPropertyOptional({ pattern: RevenuePeriodRange.PATTERN.source })
  @IsOptional()
  @IsString()
  @Matches(RevenuePeriodRange.PATTERN)
  debtPeriod?: string;

  @ApiPropertyOptional({ enum: REVENUE_DEBT_SCOPES, default: 'period' })
  @IsOptional()
  @IsIn(REVENUE_DEBT_SCOPES)
  debtScope?: RevenueDebtScope;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
    default: 1,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  debtPage: number = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  debtPageSize: number = 20;

  static toQuery(
    request: RevenueStatisticsGetRequestDto,
    landlordId: Uuid,
  ): RevenueStatisticsGetQuery {
    return new RevenueStatisticsGetQuery(
      landlordId,
      RevenuePeriodRange.create(request.from, request.to, request.debtPeriod),
      request.buildingId,
      request.debtPage,
      request.debtPageSize,
      request.debtScope,
    );
  }
}
