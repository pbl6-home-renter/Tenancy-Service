import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDefined, IsOptional, Matches } from 'class-validator';
import { ReadingPeriod } from 'modules/meter-reading/domain/value-objects/reading-period.vo';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { IsUuid } from 'shared/presentation/validators/is-uuid.decorator';
import { InvoiceGenerateCommand } from '../../../application/commands/invoice-generate/invoice-generate.command';

export class InvoiceGenerateRequestDto {
  @ApiProperty({ format: 'uuid' })
  @IsDefined()
  @IsUuid()
  buildingId: Uuid;

  @ApiProperty({ pattern: ReadingPeriod.PATTERN.source, example: '2026-10' })
  @Matches(ReadingPeriod.PATTERN)
  period: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUuid()
  roomId?: Uuid;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUuid()
  contractId?: Uuid;

  toCommand(landlordId: Uuid): InvoiceGenerateCommand {
    return new InvoiceGenerateCommand(
      landlordId,
      this.buildingId,
      ReadingPeriod.create(this.period),
      this.roomId,
      this.contractId,
    );
  }
}
