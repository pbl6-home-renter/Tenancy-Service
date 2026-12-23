import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ContractExtendCommand } from '../../../application/commands/contract-extend/contract-extend.command';

export class ExtendContractRequest {
  @ApiProperty({ format: 'date', example: '2027-06-30' })
  @IsDateString()
  newEndDate: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 500 })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  addendumMediaIds?: Uuid[];

  static toCommand(
    request: ExtendContractRequest,
    contractId: Uuid,
    landlordId: Uuid,
  ): ContractExtendCommand {
    return new ContractExtendCommand(
      contractId,
      landlordId,
      request.newEndDate,
      request.description,
      request.addendumMediaIds,
    );
  }
}
