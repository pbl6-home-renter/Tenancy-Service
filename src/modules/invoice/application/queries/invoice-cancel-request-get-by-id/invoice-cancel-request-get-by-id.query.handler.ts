import { Inject } from '@nestjs/common';
import { QueryHandler, type IQueryHandler } from '@nestjs/cqrs';
import { INVOICE_DI_TOKEN } from '../../../invoice.di-token';
import { InvoiceCancelPhase } from '../../../domain/enums/invoice-cancel-phase.enum';
import { InvoiceStatus } from '../../../domain/enums/invoice-status.enum';
import { InvoiceCancelRequestNotFoundException } from '../../../domain/exceptions/invoice-cancel-request-not-found.exception';
import { InvoiceNotFoundException } from '../../../domain/exceptions/invoice-not-found.exception';
import type { InvoiceCancelOperationRepository } from '../../../domain/repositories/invoice-cancel-operation.repository';
import type { InvoiceRepository } from '../../../domain/repositories/invoice.repository';
import { InvoiceOwnershipService } from '../../services/invoice-ownership.service';
import { InvoiceCancelRequestGetByIdQuery } from './invoice-cancel-request-get-by-id.query';
import type { InvoiceCancelRequestGetByIdResult } from './invoice-cancel-request-get-by-id.result';

@QueryHandler(InvoiceCancelRequestGetByIdQuery)
export class InvoiceCancelRequestGetByIdQueryHandler implements IQueryHandler<
  InvoiceCancelRequestGetByIdQuery,
  InvoiceCancelRequestGetByIdResult
> {
  constructor(
    @Inject(INVOICE_DI_TOKEN.REPOSITORY)
    private readonly invoices: InvoiceRepository,
    @Inject(INVOICE_DI_TOKEN.CANCEL_OPERATION)
    private readonly operations: InvoiceCancelOperationRepository,
    private readonly ownership: InvoiceOwnershipService,
  ) {}

  async execute(
    query: InvoiceCancelRequestGetByIdQuery,
  ): Promise<InvoiceCancelRequestGetByIdResult> {
    const invoice = await this.invoices.findById(query.invoiceId);
    if (!invoice) throw new InvoiceNotFoundException();
    await this.ownership.assertLandlord(invoice, query.landlordId);

    const operation = await this.operations.findById(query.requestId);
    if (!operation || operation.invoiceId !== invoice.id) {
      throw new InvoiceCancelRequestNotFoundException();
    }
    const { phase, requestId } = operation;
    return {
      requestId,
      status:
        phase === InvoiceCancelPhase.SUCCEEDED ||
        phase === InvoiceCancelPhase.FAILED
          ? phase
          : 'pending',
      invoiceStatus:
        phase === InvoiceCancelPhase.VOID_COMMITTED ||
        phase === InvoiceCancelPhase.SUCCEEDED
          ? InvoiceStatus.VOID
          : InvoiceStatus.ISSUED,
      ...(phase === InvoiceCancelPhase.FAILED
        ? { failureCode: operation.failureCode }
        : {}),
    };
  }
}
