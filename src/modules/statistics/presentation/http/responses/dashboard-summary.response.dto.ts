import { ApiProperty } from '@nestjs/swagger';
import { DashboardSummary } from '../../../infrastructure/services/dashboard-summary.service';

class DashboardBuildingsDto {
  @ApiProperty() active: number;
  @ApiProperty() pending: number;
  @ApiProperty() rejected: number;
  @ApiProperty() empty: number;
}

class DashboardRoomsDto {
  @ApiProperty() total: number;
  @ApiProperty() rented: number;
}

class DashboardContractsDto {
  @ApiProperty() active: number;
  @ApiProperty() draft: number;
  @ApiProperty() suspended: number;
  @ApiProperty() overdue: number;
  @ApiProperty() expiringIn30Days: number;
}

class DashboardInvoicesDto {
  @ApiProperty() pending: number;
  @ApiProperty({ type: Number, nullable: true }) unpaid: number | null;
}

class DashboardIssuesDto {
  @ApiProperty() open: number;
  @ApiProperty() urgent: number;
}

export class DashboardSummaryResponseDto implements DashboardSummary {
  @ApiProperty({ type: DashboardBuildingsDto })
  buildings: DashboardBuildingsDto;
  @ApiProperty({ type: DashboardRoomsDto }) rooms: DashboardRoomsDto;
  @ApiProperty({ type: DashboardContractsDto })
  contracts: DashboardContractsDto;
  @ApiProperty({ type: DashboardInvoicesDto }) invoices: DashboardInvoicesDto;
  @ApiProperty({ type: DashboardIssuesDto, nullable: true })
  issues: DashboardIssuesDto | null;
  @ApiProperty({ type: Boolean, nullable: true }) hasReceivingAccount:
    boolean | null;
}
