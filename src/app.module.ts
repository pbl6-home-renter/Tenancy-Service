import { Module } from '@nestjs/common';
import { ChatContactModule } from './modules/chat-contact/chat-contact.module';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { LoggingExceptionFilter } from 'shared/presentation/http/filters/error-handling-exception.filter';
import { ResponseTransformInterceptor } from 'shared/presentation/http/interceptors/response-transform.interceptor';
import { SharedModule } from 'shared/shared.module';
import { SecurityModule } from 'shared/security.module';
import { HealthModule } from 'modules/health/health.module';
import { OutboxModule } from 'modules/outbox/outbox.module';
import { BuildingModule } from 'modules/building/building.module';
import { RoomModule } from 'modules/room/room.module';
import { ContractModule } from 'modules/contract/contract.module';
import { RatePolicyModule } from 'modules/rate-policy/rate-policy.module';
import { BillingSettingModule } from 'modules/billing-setting/billing-setting.module';
import { MeterReadingModule } from 'modules/meter-reading/meter-reading.module';
import { InvoiceModule } from 'modules/invoice/invoice.module';
import { AdministrativeUnitModule } from 'modules/administrative-unit/administrative-unit.module';
import { MediaOwnershipModule } from 'modules/media/media-ownership.module';
import { IssueContextModule } from 'modules/issue-context/issue-context.module';
import { RoommateProfileModule } from 'modules/roommate-profile/roommate-profile.module';
import { MatchRequestModule } from 'modules/match-request/match-request.module';
import { DashboardModule } from 'modules/dashboard/dashboard.module';
import { StatisticsModule } from 'modules/statistics/statistics.module';

@Module({
  imports: [
    ChatContactModule,
    SharedModule,
    SecurityModule,
    RoomModule,
    ContractModule,
    RatePolicyModule,
    BillingSettingModule,
    MeterReadingModule,
    InvoiceModule,
    OutboxModule,
    HealthModule,
    BuildingModule,
    AdministrativeUnitModule,
    MediaOwnershipModule,
    IssueContextModule,
    RoommateProfileModule,
    MatchRequestModule,
    DashboardModule,
    StatisticsModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: LoggingExceptionFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseTransformInterceptor,
    },
  ],
})
export class AppModule {}
