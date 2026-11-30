import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { ApiExcludeController } from '@nestjs/swagger';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InternalOnly } from 'shared/presentation/decorators/auth/internal-only.decorator';
import { InvoicePaymentContextQuery } from '../../../application/queries/invoice-payment-context/invoice-payment-context.query';
import { InvoicePaymentContextRequest } from '../requests/invoice-payment-context.request.dto';
import { InvoicePaymentContextResponseDto } from '../responses/invoice-payment-context.response.dto';

@ApiExcludeController()
@InternalOnly()
@Controller('internal/payment/invoices')
export class InvoicePaymentInternalController {
  constructor(private readonly queries: QueryBus) {}

  @Get(':invoiceId')
  lookup(
    @Param('invoiceId', ParseUUIDPipe) invoiceId: Uuid,
    @Query() query: InvoicePaymentContextRequest,
  ): Promise<InvoicePaymentContextResponseDto> {
    return this.queries.execute(
      new InvoicePaymentContextQuery(invoiceId, query.actorId, query.action),
    );
  }
}
