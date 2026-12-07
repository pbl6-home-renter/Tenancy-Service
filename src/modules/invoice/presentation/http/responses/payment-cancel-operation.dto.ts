import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { InvoiceCancelResult } from '../../../application/commands/invoice-cancel/invoice-cancel.result';
import { InvoiceStatus } from '../../../domain/enums/invoice-status.enum';

export class PaymentCancelOperationDto {
  @ApiProperty({ format: 'uuid' })
  requestId: Uuid;

  @ApiProperty({ enum: ['pending', 'succeeded', 'failed'] })
  status: 'pending' | 'succeeded' | 'failed';

  @ApiProperty({ enum: [InvoiceStatus.ISSUED, InvoiceStatus.VOID] })
  invoiceStatus: InvoiceStatus.ISSUED | InvoiceStatus.VOID;

  @ApiPropertyOptional({ type: String, nullable: true })
  failureCode?: string | null;

  static fromResult(
    result: Extract<InvoiceCancelResult, { status: 'pending' }>,
  ): PaymentCancelOperationDto {
    return Object.assign(new PaymentCancelOperationDto(), result);
  }
}
