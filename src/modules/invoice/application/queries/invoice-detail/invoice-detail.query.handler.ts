import {
  PAYMENT_COLLECTION_TOTALS,
  PaymentCollectionTotalsPort,
} from 'modules/statistics/application/ports/payment-collection-totals.port';
import { InvoiceStatus } from '../../../domain/enums/invoice-status.enum';
import { invoiceRemainingAmount } from '../../invoice-remaining-amount';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { INVOICE_DI_TOKEN } from '../../../invoice.di-token';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { InvoiceForbiddenException } from '../../../domain/exceptions/invoice-forbidden.exception';
import { InvoiceNotFoundException } from '../../../domain/exceptions/invoice-not-found.exception';
import {
  InvoiceDetailView,
  InvoiceReadPort,
} from '../../ports/invoice-read.port';
import { InvoiceDetailQuery } from './invoice-detail.query';

@QueryHandler(InvoiceDetailQuery)
export class InvoiceDetailQueryHandler implements IQueryHandler<
  InvoiceDetailQuery,
  InvoiceDetailView
> {
  constructor(
    @Inject(INVOICE_DI_TOKEN.READ)
    private readonly invoices: InvoiceReadPort,
    @Inject(PAYMENT_COLLECTION_TOTALS)
    private readonly collections: PaymentCollectionTotalsPort,
  ) {}

  async execute(query: InvoiceDetailQuery): Promise<InvoiceDetailView> {
    if (query.role === UserRole.TENANT) {
      const view = await this.invoices.findIssuedByIdForTenant(
        query.invoiceId,
        query.userId,
      );
      if (!view) throw new InvoiceNotFoundException();
      const { invoice } = view;
      const totals =
        invoice.status === InvoiceStatus.ISSUED
          ? await this.collections.getTotals(
              [invoice.id],
              new Map([[invoice.id, invoice.totalAmount]]),
            )
          : [];
      return {
        ...view,
        paidAt:
          invoice.paidAt ??
          (totals?.[0]?.paidAt ? new Date(totals[0].paidAt) : null),
        remainingAmount: invoiceRemainingAmount(
          invoice.status,
          invoice.totalAmount,
          totals?.[0]?.collectedAmount,
        ),
      };
    }
    const view = await this.invoices.findById(query.invoiceId);
    if (!view) throw new InvoiceNotFoundException();
    if (view.landlordId !== query.userId) throw new InvoiceForbiddenException();
    return view;
  }
}
