import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { BuildingNotOwnedException } from 'modules/building/domain/exceptions/building-not-owned.exception';
import { InvoiceDecimal } from 'modules/invoice/domain/value-objects/invoice-decimal.vo';
import { RevenueCollectionCalculator } from '../../../domain/services/revenue-collection.calculator';
import {
  REVENUE_INVOICE_READ,
  RevenueInvoiceReadPort,
} from '../../ports/revenue-invoice-read.port';
import {
  PAYMENT_COLLECTION_TOTALS,
  PaymentCollectionTotalsPort,
} from '../../ports/payment-collection-totals.port';
import { RevenueStatisticsGetQuery } from './revenue-statistics-get.query';
import {
  RevenueDebtResult,
  RevenuePeriodResult,
  RevenueStatisticsResult,
} from './revenue-statistics-get.result';

const vietnamDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

@QueryHandler(RevenueStatisticsGetQuery)
export class RevenueStatisticsGetQueryHandler implements IQueryHandler<
  RevenueStatisticsGetQuery,
  RevenueStatisticsResult
> {
  constructor(
    @Inject(REVENUE_INVOICE_READ)
    private readonly invoices: RevenueInvoiceReadPort,
    @Inject(PAYMENT_COLLECTION_TOTALS)
    private readonly collections: PaymentCollectionTotalsPort,
  ) {}

  async execute(
    query: RevenueStatisticsGetQuery,
  ): Promise<RevenueStatisticsResult> {
    const { range, landlordId, buildingId } = query;
    if (
      buildingId &&
      !(await this.invoices.ownsBuilding(buildingId, landlordId))
    ) {
      throw new BuildingNotOwnedException(buildingId, landlordId);
    }
    const invoices = await this.invoices.findIssued(
      landlordId,
      range.from,
      range.to,
      buildingId,
    );
    const totals = await this.collections.getTotals(
      invoices.map((invoice) => invoice.invoiceId),
    );
    const periods: RevenuePeriodResult[] = range.periods.map((period) => ({
      period,
      issuedTotal: '0',
      rentIssuedTotal: '0',
      serviceIssuedTotal: '0',
      invoiceCount: 0,
      collectedAmount: totals === null ? null : '0',
      refundedAmount: totals === null ? null : '0',
      netCollectedAmount: totals === null ? null : '0',
      outstandingAmount: totals === null ? null : '0',
      excessAmount: totals === null ? null : '0',
      unpaidCount: totals === null ? null : 0,
      partialCount: totals === null ? null : 0,
      paidCount: totals === null ? null : 0,
      overpaidCount: totals === null ? null : 0,
    }));
    const byPeriod = new Map(periods.map((period) => [period.period, period]));
    const byInvoice = new Map(
      totals?.map((total) => [total.invoiceId, total]) ?? [],
    );
    const debts: RevenueDebtResult[] = [];
    const today = vietnamDate.format(new Date());
    for (const invoice of invoices) {
      const period = byPeriod.get(invoice.period)!;
      period.issuedTotal = (
        BigInt(period.issuedTotal) + BigInt(invoice.totalAmount)
      ).toString();
      period.rentIssuedTotal = InvoiceDecimal.create(period.rentIssuedTotal)
        .plus(InvoiceDecimal.create(invoice.rentAmount))
        .toString();
      period.invoiceCount++;
      if (totals === null) continue;
      const total = byInvoice.get(invoice.invoiceId)!;
      const amounts = RevenueCollectionCalculator.calculate(
        invoice.totalAmount,
        total.collectedAmount,
        total.refundedAmount,
      );
      for (const key of [
        'collectedAmount',
        'refundedAmount',
        'netCollectedAmount',
        'outstandingAmount',
        'excessAmount',
      ] as const) {
        period[key] = (BigInt(period[key]!) + BigInt(amounts[key])).toString();
      }
      if (amounts.collectionStatus === 'paid') period.paidCount!++;
      else if (amounts.collectionStatus === 'unpaid') period.unpaidCount!++;
      else period.partialCount!++;
      if (BigInt(amounts.excessAmount) > 0n) period.overpaidCount!++;
      if (
        (query.debtScope === 'range' || invoice.period === range.debtPeriod) &&
        BigInt(amounts.outstandingAmount) > 0n
      ) {
        const { rentAmount: _rentAmount, issuedAt, ...debt } = invoice;
        debts.push({
          ...debt,
          issuedAt: issuedAt?.toISOString() ?? null,
          isOverdue: debt.dueDate !== null && debt.dueDate < today,
          collectedAmount: amounts.collectedAmount,
          outstandingAmount: amounts.outstandingAmount,
        });
      }
    }
    for (const period of periods) {
      period.serviceIssuedTotal = InvoiceDecimal.create(period.issuedTotal)
        .minus(InvoiceDecimal.create(period.rentIssuedTotal))
        .toString();
    }
    debts.sort((left, right) => {
      const a = BigInt(left.outstandingAmount),
        b = BigInt(right.outstandingAmount);
      return a === b
        ? left.invoiceId.localeCompare(right.invoiceId)
        : a > b
          ? -1
          : 1;
    });
    const totalPages = Math.ceil(debts.length / query.debtPageSize);
    const start = (query.debtPage - 1) * query.debtPageSize;
    return {
      from: range.from,
      to: range.to,
      buildingId: buildingId ?? null,
      debtPeriod: range.debtPeriod,
      collectionUnavailable: totals === null,
      periods,
      debts:
        totals === null
          ? null
          : {
              items: debts.slice(start, start + query.debtPageSize),
              pagination: {
                type: 'offset',
                pageNo: query.debtPage,
                pageSize: query.debtPageSize,
                totalItems: debts.length,
                totalPages,
                hasNextPage: query.debtPage < totalPages,
                hasPreviousPage: query.debtPage > 1,
              },
            },
    };
  }
}
