import { ApiProperty } from '@nestjs/swagger';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

export class RevenueDebtResponseDto {
  @ApiProperty({ format: 'uuid' }) invoiceId: Uuid;
  @ApiProperty() invoiceCode: string;
  @ApiProperty() period: string;
  @ApiProperty() totalAmount: string;
  @ApiProperty({ format: 'uuid' }) buildingId: Uuid;
  @ApiProperty() buildingName: string;
  @ApiProperty({ format: 'uuid' }) roomId: Uuid;
  @ApiProperty() roomName: string;
  @ApiProperty() collectedAmount: string;
  @ApiProperty() outstandingAmount: string;
}
