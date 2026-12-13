import { ApiProperty } from '@nestjs/swagger';
import { RevenueStatisticsResult } from '../../../application/queries/revenue-statistics-get/revenue-statistics-get.result';
import { RevenuePeriodResponseDto } from './revenue-period.response.dto';
import { RevenueDebtPageResponseDto } from './revenue-debt-page.response.dto';

export class RevenueStatisticsResponseDto {
  @ApiProperty() from: string;
  @ApiProperty() to: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) buildingId:
    string | null;
  @ApiProperty() debtPeriod: string;
  @ApiProperty() collectionUnavailable: boolean;
  @ApiProperty({ type: [RevenuePeriodResponseDto] })
  periods: RevenuePeriodResponseDto[];
  @ApiProperty({ type: RevenueDebtPageResponseDto, nullable: true })
  debts: RevenueDebtPageResponseDto | null;

  static fromReadModel(
    result: RevenueStatisticsResult,
  ): RevenueStatisticsResponseDto {
    return Object.assign(new RevenueStatisticsResponseDto(), result);
  }
}
