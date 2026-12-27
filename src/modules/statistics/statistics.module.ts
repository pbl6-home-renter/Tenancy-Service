import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { InternalHttpModule } from 'shared/infrastructure/http/internal-http.module';
import { REVENUE_INVOICE_READ } from './application/ports/revenue-invoice-read.port';
import { PAYMENT_COLLECTION_TOTALS } from './application/ports/payment-collection-totals.port';
import { RevenueStatisticsGetQueryHandler } from './application/queries/revenue-statistics-get/revenue-statistics-get.query.handler';
import { RevenueInvoiceReadAdapter } from './infrastructure/persistence/revenue-invoice-read.adapter';
import { PaymentCollectionTotalsService } from './infrastructure/services/payment-collection-totals.service';
import { DashboardSummaryService } from './infrastructure/services/dashboard-summary.service';
import { IssueCountsService } from './infrastructure/services/issue-counts.service';
import { StatisticsController } from './presentation/http/controllers/statistics.controller';

@Module({
  imports: [CqrsModule, InternalHttpModule],
  controllers: [StatisticsController],
  exports: [PAYMENT_COLLECTION_TOTALS, IssueCountsService],
  providers: [
    RevenueStatisticsGetQueryHandler,
    DashboardSummaryService,
    IssueCountsService,
    { provide: REVENUE_INVOICE_READ, useClass: RevenueInvoiceReadAdapter },
    {
      provide: PAYMENT_COLLECTION_TOTALS,
      useClass: PaymentCollectionTotalsService,
    },
  ],
})
export class StatisticsModule {}
