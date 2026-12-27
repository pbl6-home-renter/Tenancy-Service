import { ApiProperty } from '@nestjs/swagger';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceMyListView } from '../../../application/ports/invoice-read.port';
import { InvoiceStatus } from '../../../domain/enums/invoice-status.enum';

export class InvoiceMyListResponseDto implements InvoiceMyListView {
  @ApiProperty({ type: Boolean }) landlordLocked: boolean;
  @ApiProperty({ format: 'uuid' }) id: Uuid;
  @ApiProperty() code: string;
  @ApiProperty({ format: 'uuid' }) contractId: Uuid;
  @ApiProperty() roomName: string;
  @ApiProperty({ example: '2026-10' }) period: string;
  @ApiProperty({ type: String }) totalAmount: string;
  @ApiProperty({
    enum: [InvoiceStatus.ISSUED, InvoiceStatus.PAID, InvoiceStatus.VOID],
  })
  invoiceStatus: InvoiceStatus.ISSUED | InvoiceStatus.PAID | InvoiceStatus.VOID;
  @ApiProperty({ type: Date, nullable: true }) paidAt: Date | null;
  @ApiProperty({ type: Date, nullable: true }) issuedAt: Date | null;

  @ApiProperty({ type: String, format: 'date', nullable: true }) dueDate:
    string | null;
  @ApiProperty({ type: String, nullable: true }) remainingAmount: string | null;

  static fromView(view: InvoiceMyListView): InvoiceMyListResponseDto {
    return Object.assign(new InvoiceMyListResponseDto(), view, {
      dueDate: view.dueDate ?? null,
      remainingAmount: view.remainingAmount ?? null,
    });
  }
}
