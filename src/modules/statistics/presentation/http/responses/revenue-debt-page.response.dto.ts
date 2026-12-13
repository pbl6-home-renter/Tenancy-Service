import { ApiProperty } from '@nestjs/swagger';
import { OffsetPaginationDto } from 'shared/presentation/pagination/offset-pagination.dto';
import { RevenueDebtResponseDto } from './revenue-debt.response.dto';

export class RevenueDebtPageResponseDto {
  @ApiProperty({ type: [RevenueDebtResponseDto] })
  items: RevenueDebtResponseDto[];
  @ApiProperty({ type: OffsetPaginationDto }) pagination: OffsetPaginationDto;
}
