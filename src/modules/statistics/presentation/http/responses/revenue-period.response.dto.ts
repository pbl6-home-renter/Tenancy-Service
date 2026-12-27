import { ApiProperty } from '@nestjs/swagger';

export class RevenuePeriodResponseDto {
  @ApiProperty({ example: '2026-11' }) period: string;
  @ApiProperty({ example: '7500000' }) issuedTotal: string;
  @ApiProperty({ example: '6000000' }) rentIssuedTotal: string;
  @ApiProperty({ example: '1500000' }) serviceIssuedTotal: string;
  @ApiProperty({ minimum: 0 }) invoiceCount: number;
  @ApiProperty({ type: String, nullable: true }) collectedAmount: string | null;
  @ApiProperty({ type: String, nullable: true }) refundedAmount: string | null;
  @ApiProperty({ type: String, nullable: true }) netCollectedAmount:
    string | null;
  @ApiProperty({ type: String, nullable: true }) outstandingAmount:
    string | null;
  @ApiProperty({ type: String, nullable: true }) excessAmount: string | null;
  @ApiProperty({ type: Number, nullable: true }) unpaidCount: number | null;
  @ApiProperty({ type: Number, nullable: true }) partialCount: number | null;
  @ApiProperty({ type: Number, nullable: true }) paidCount: number | null;
  @ApiProperty({ type: Number, nullable: true }) overpaidCount: number | null;
}
