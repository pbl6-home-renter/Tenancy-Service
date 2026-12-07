import { ApiProperty } from '@nestjs/swagger';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { InvoiceCancelResult } from '../../../application/commands/invoice-cancel/invoice-cancel.result';
import { InvoiceStatus } from '../../../domain/enums/invoice-status.enum';

export class InvoiceCancelResponseDto {
  @ApiProperty({ format: 'uuid' }) id: Uuid;
  @ApiProperty({ enum: [InvoiceStatus.VOID] })
  invoiceStatus: InvoiceStatus.VOID;
  @ApiProperty() voidReason: string;

  static fromResult(
    result: Extract<InvoiceCancelResult, { status: 'succeeded' }>,
  ): InvoiceCancelResponseDto {
    return Object.assign(new InvoiceCancelResponseDto(), {
      id: result.id,
      invoiceStatus: InvoiceStatus.VOID,
      voidReason: result.voidReason,
    });
  }
}
