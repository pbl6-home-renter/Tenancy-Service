import { InvoiceStatus } from '../../../domain/enums/invoice-status.enum';
import { ApiProperty, OmitType } from '@nestjs/swagger';
import { InvoiceDetailView } from '../../../application/ports/invoice-read.port';
import { InvoiceDetailResponseDto } from './invoice-detail.response.dto';

export class InvoiceTenantDetailResponseDto extends OmitType(
  InvoiceDetailResponseDto,
  ['voidReason'] as const,
) {
  @ApiProperty({
    enum: [InvoiceStatus.ISSUED, InvoiceStatus.PAID, InvoiceStatus.VOID],
  })
  declare invoiceStatus:
    InvoiceStatus.ISSUED | InvoiceStatus.PAID | InvoiceStatus.VOID;

  @ApiProperty({ type: Boolean }) landlordLocked: boolean;

  @ApiProperty({ type: String, format: 'date', nullable: true }) dueDate:
    string | null;
  @ApiProperty({ type: String, nullable: true }) remainingAmount: string | null;

  static fromView(view: InvoiceDetailView): InvoiceTenantDetailResponseDto {
    const response = Object.assign(
      new InvoiceTenantDetailResponseDto(),
      InvoiceDetailResponseDto.fromView(view),
    );
    response.landlordLocked = view.landlordLocked ?? false;
    response.paidAt = view.paidAt ?? view.invoice.paidAt;
    response.dueDate = view.dueDate ?? null;
    response.remainingAmount = view.remainingAmount ?? null;
    Reflect.deleteProperty(response, 'voidReason');
    return response;
  }
}
