import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { isValidUuid, type Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceCancelCommand } from '../../../application/commands/invoice-cancel/invoice-cancel.command';

export class InvoiceCancelRequestDto {
  static readonly unexpectedFieldCode = 'VALIDATION_FAILED';
  @ApiProperty({ minLength: 1, maxLength: 500 })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  @Matches(/\S/)
  reason: string;

  static toCommand(
    request: InvoiceCancelRequestDto,
    invoiceId: Uuid,
    landlordId: Uuid,
    idempotencyKey?: string,
  ): InvoiceCancelCommand {
    if (idempotencyKey !== undefined && !isValidUuid(idempotencyKey)) {
      throw new ValidationException('Idempotency-Key must be a UUID');
    }
    return new InvoiceCancelCommand(
      invoiceId,
      landlordId,
      request.reason,
      idempotencyKey?.toLowerCase() as Uuid | undefined,
    );
  }
}
