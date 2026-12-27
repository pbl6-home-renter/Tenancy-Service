import {
  PAYMENT_COLLECTION_TOTALS,
  PaymentCollectionTotalsPort,
} from 'modules/statistics/application/ports/payment-collection-totals.port';
import { InvoiceStatus } from '../../../domain/enums/invoice-status.enum';
import { invoiceRemainingAmount } from '../../invoice-remaining-amount';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { PaginatedResult } from 'shared/application/pagination/paginated-result';
import { INVOICE_DI_TOKEN } from '../../../invoice.di-token';
import {
  InvoiceMyListView,
  InvoiceReadPort,
} from '../../ports/invoice-read.port';
import { InvoiceMyListQuery } from './invoice-my-list.query';

@QueryHandler(InvoiceMyListQuery)
export class InvoiceMyListQueryHandler implements IQueryHandler<
  InvoiceMyListQuery,
  PaginatedResult<InvoiceMyListView>
> {
  constructor(
    @Inject(INVOICE_DI_TOKEN.READ)
    private readonly invoices: InvoiceReadPort,
    @Inject(PAYMENT_COLLECTION_TOTALS)
    private readonly collections: PaymentCollectionTotalsPort,
  ) {}

  async execute(
    query: InvoiceMyListQuery,
  ): Promise<PaginatedResult<InvoiceMyListView>> {
    const page = await this.invoices.findPageByTenant(
      query.tenantId,
      query.options,
    );
    const faceValues = new Map(
      page.data
        .filter((invoice) => invoice.invoiceStatus === InvoiceStatus.ISSUED)
        .map((invoice) => [invoice.id, invoice.totalAmount]),
    );
    const totals = await this.collections.getTotals(
      [...faceValues.keys()],
      faceValues,
    );
    const amounts = new Map(totals?.map((total) => [total.invoiceId, total]));
    return {
      ...page,
      data: page.data.map((invoice) => ({
        ...invoice,
        paidAt:
          invoice.paidAt ??
          (amounts.get(invoice.id)?.paidAt
            ? new Date(amounts.get(invoice.id)!.paidAt!)
            : null),
        remainingAmount: invoiceRemainingAmount(
          invoice.invoiceStatus,
          invoice.totalAmount,
          amounts.get(invoice.id)?.collectedAmount,
        ),
      })),
    };
  }
}
