import { ApiProperty } from '@nestjs/swagger';

export class InvoiceTierDetailResponseDto {
  @ApiProperty() step: number;
  @ApiProperty() from: number;
  @ApiProperty({ type: Number, nullable: true }) to: number | null;
  @ApiProperty({ type: String }) price: string;
  @ApiProperty({ type: String }) quantity: string;
  @ApiProperty({ type: String }) amount: string;
}
