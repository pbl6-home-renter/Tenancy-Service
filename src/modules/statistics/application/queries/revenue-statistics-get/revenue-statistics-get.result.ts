import { RevenueInvoice } from '../../ports/revenue-invoice-read.port';

export interface RevenuePeriodResult {
  period: string;
  issuedTotal: string;
  rentIssuedTotal: string;
  serviceIssuedTotal: string;
  invoiceCount: number;
  collectedAmount: string | null;
  refundedAmount: string | null;
  netCollectedAmount: string | null;
  outstandingAmount: string | null;
  excessAmount: string | null;
  unpaidCount: number | null;
  partialCount: number | null;
  paidCount: number | null;
  overpaidCount: number | null;
}

export interface RevenueDebtResult extends Omit<
  RevenueInvoice,
  'rentAmount' | 'issuedAt'
> {
  issuedAt: string | null;
  isOverdue: boolean;
  collectedAmount: string;
  outstandingAmount: string;
}

export interface RevenueDebtPageResult {
  items: RevenueDebtResult[];
  pagination: {
    type: 'offset';
    pageNo: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

export interface RevenueStatisticsResult {
  from: string;
  to: string;
  buildingId: string | null;
  debtPeriod: string;
  collectionUnavailable: boolean;
  periods: RevenuePeriodResult[];
  debts: RevenueDebtPageResult | null;
}
