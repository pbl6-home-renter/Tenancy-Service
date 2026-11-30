import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { INVOICE_DI_TOKEN } from '../../../invoice.di-token';
import { InvoiceNotFoundException } from '../../../domain/exceptions/invoice-not-found.exception';
import {
  InvoicePaymentAction,
  InvoicePaymentContext,
  InvoicePaymentContextPort,
} from '../../ports/invoice-payment-context.port';
import { InvoicePaymentContextQuery } from './invoice-payment-context.query';

@QueryHandler(InvoicePaymentContextQuery)
export class InvoicePaymentContextQueryHandler implements IQueryHandler<
  InvoicePaymentContextQuery,
  InvoicePaymentContext
> {
  constructor(
    @Inject(INVOICE_DI_TOKEN.PAYMENT_CONTEXT)
    private readonly invoices: InvoicePaymentContextPort,
  ) {}

  async execute(
    query: InvoicePaymentContextQuery,
  ): Promise<InvoicePaymentContext> {
    const invoice = await this.invoices.findById(query.invoiceId);
    const actorId = query.actorId.toLowerCase();
    if (
      !invoice ||
      !Object.values(InvoicePaymentAction).includes(query.action) ||
      (invoice.landlordId.toLowerCase() !== actorId &&
        (query.action === InvoicePaymentAction.WRITE ||
          !invoice.issuedTenantIds?.some((id) => id.toLowerCase() === actorId)))
    )
      throw new InvoiceNotFoundException();

    return {
      invoiceId: invoice.invoiceId,
      totalAmount: invoice.totalAmount,
      invoiceStatus: invoice.invoiceStatus,
      landlordId: invoice.landlordId,
      tenantIds:
        invoice.issuedTenantIds === null ? [] : [...invoice.issuedTenantIds],
      tenantSnapshotAvailable: invoice.issuedTenantIds !== null,
    };
  }
}
