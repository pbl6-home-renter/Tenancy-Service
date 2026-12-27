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
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  issuedAt: string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true })
  dueDate: string | null;
  @ApiProperty() isOverdue: boolean;
  @ApiProperty({ type: String, nullable: true }) tenantName: string | null;
  @ApiProperty({ type: String, nullable: true }) tenantPhone: string | null;
  @ApiProperty() collectedAmount: string;
  @ApiProperty() outstandingAmount: string;
}
