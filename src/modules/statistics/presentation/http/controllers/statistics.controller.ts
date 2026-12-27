import { Controller, Get, HttpCode, HttpStatus, Query } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuthenticatedUser } from 'shared/application/auth/authenticated-user';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import {
  AllowLocked,
  Roles,
} from 'shared/presentation/decorators/auth/access-control.decorators';
import { CurrentUser } from 'shared/presentation/decorators/auth/current-user.decorator';
import { ApiSuccessResponse } from 'shared/presentation/decorators/api-success-response.decorator';
import { ResponseCode } from 'shared/presentation/decorators/response-code.decorator';
import { RevenueStatisticsGetQuery } from '../../../application/queries/revenue-statistics-get/revenue-statistics-get.query';
import { RevenueStatisticsResult } from '../../../application/queries/revenue-statistics-get/revenue-statistics-get.result';
import { RevenueStatisticsGetRequestDto } from '../requests/revenue-statistics-get.request.dto';
import { RevenueStatisticsResponseDto } from '../responses/revenue-statistics.response.dto';
import { DashboardSummaryService } from '../../../infrastructure/services/dashboard-summary.service';
import { DashboardSummaryResponseDto } from '../responses/dashboard-summary.response.dto';
import { StatisticsResponseCodeConstant } from '../constants/statistics-response-code.constant';

@ApiTags('Statistics')
@ApiBearerAuth()
@Roles(UserRole.LANDLORD)
@Controller('statistics')
export class StatisticsController {
  constructor(
    private readonly queries: QueryBus,
    private readonly dashboard: DashboardSummaryService,
  ) {}

  @Get('dashboard-summary')
  @AllowLocked(UserRole.LANDLORD)
  @HttpCode(HttpStatus.OK)
  @ResponseCode('DASHBOARD_SUMMARY_FETCHED')
  @ApiOperation({
    operationId: 'getDashboardSummary',
    summary: 'Get dashboard counts for the current landlord',
  })
  @ApiSuccessResponse({
    code: 'DASHBOARD_SUMMARY_FETCHED',
    dataDto: DashboardSummaryResponseDto,
  })
  dashboardSummary(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DashboardSummaryResponseDto> {
    return this.dashboard.get(user.id);
  }

  @Get('revenue')
  @AllowLocked(UserRole.LANDLORD)
  @HttpCode(HttpStatus.OK)
  @ResponseCode(StatisticsResponseCodeConstant.REVENUE_STATISTICS_FETCHED)
  @ApiOperation({
    operationId: 'getStatisticsRevenue',
    summary: 'Get landlord revenue and outstanding balances by invoice period',
  })
  @ApiSuccessResponse({
    code: StatisticsResponseCodeConstant.REVENUE_STATISTICS_FETCHED,
    dataDto: RevenueStatisticsResponseDto,
  })
  @ApiResponse({ status: 401, description: 'UNAUTHORIZED' })
  @ApiResponse({ status: 403, description: 'FORBIDDEN' })
  @ApiResponse({
    status: 422,
    description: 'VALIDATION_FAILED, INVALID_UUID, or UNEXPECTED_FIELD',
  })
  async revenue(
    @CurrentUser() user: AuthenticatedUser,
    @Query() request: RevenueStatisticsGetRequestDto,
  ): Promise<RevenueStatisticsResponseDto> {
    const result = await this.queries.execute<
      RevenueStatisticsGetQuery,
      RevenueStatisticsResult
    >(RevenueStatisticsGetRequestDto.toQuery(request, user.id));
    return RevenueStatisticsResponseDto.fromReadModel(result);
  }
}
