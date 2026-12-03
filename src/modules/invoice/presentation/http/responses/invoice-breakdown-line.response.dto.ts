import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BillingUnit } from 'modules/rate-policy/domain/enums/billing-unit.enum';
import { RateKind } from 'modules/rate-policy/domain/enums/rate-kind.enum';
import { RateType } from 'modules/rate-policy/domain/enums/rate-type.enum';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceTierDetailResponseDto } from './invoice-tier-detail.response.dto';

export class InvoiceBreakdownLineResponseDto {
  @ApiProperty({ enum: RateType }) type: RateType;
  @ApiProperty() name: string;
  @ApiProperty({ enum: RateKind }) rateKind: RateKind;
  @ApiProperty({ type: String, nullable: true }) unitPrice: string | null;
  @ApiProperty({ type: String }) quantity: string;
  @ApiProperty({ enum: BillingUnit }) unit: BillingUnit;
  @ApiProperty({ example: '2026-10-01' }) serviceStart: string;
  @ApiProperty({ example: '2026-10-31' }) serviceEnd: string;
  @ApiProperty({ example: '1.000000' }) prorateRatio: string;
  @ApiProperty({ type: String }) amount: string;
  @ApiPropertyOptional({ type: [InvoiceTierDetailResponseDto] })
  tierDetail?: InvoiceTierDetailResponseDto[];
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Meter lines only; null for per-head utilities, other fees and legacy invoices',
  })
  previousReading: string | null;
  @ApiProperty({ type: String, nullable: true }) currentReading: string | null;
  @ApiProperty({ type: [String], format: 'uuid' }) evidenceMediaIds: Uuid[];
}
