import { HttpStatus } from '@nestjs/common';
import type { SuccessResponse } from 'shared/presentation/http/interceptors/response-transform.interceptor';
import type { InvoiceCancelResult } from '../../../application/commands/invoice-cancel/invoice-cancel.result';
import { InvoiceCancelResponseCodeConstant as Code } from '../constants/invoice-cancel-response-code.constant';
import { InvoiceCancelResponseDto } from './invoice-cancel.response.dto';
import { PaymentCancelOperationDto } from './payment-cancel-operation.dto';

export class InvoiceCancelResultResponseDto implements SuccessResponse<
  InvoiceCancelResponseDto | PaymentCancelOperationDto
> {
  private constructor(
    readonly statusCode: HttpStatus.OK | HttpStatus.ACCEPTED,
    readonly code:
      typeof Code.INVOICE_CANCELLED | typeof Code.INVOICE_CANCELLATION_PENDING,
    readonly data: InvoiceCancelResponseDto | PaymentCancelOperationDto,
  ) {}

  static fromResult(
    result: InvoiceCancelResult,
  ): InvoiceCancelResultResponseDto {
    if (result.status === 'succeeded') {
      return new InvoiceCancelResultResponseDto(
        HttpStatus.OK,
        Code.INVOICE_CANCELLED,
        InvoiceCancelResponseDto.fromResult(result),
      );
    }

    return new InvoiceCancelResultResponseDto(
      HttpStatus.ACCEPTED,
      Code.INVOICE_CANCELLATION_PENDING,
      PaymentCancelOperationDto.fromResult(result),
    );
  }
}
