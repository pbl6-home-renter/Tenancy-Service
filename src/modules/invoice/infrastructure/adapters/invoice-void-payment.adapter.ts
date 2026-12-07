import { Inject, Injectable } from '@nestjs/common';
import { INTERNAL_HTTP_DI_TOKEN } from 'shared/application/di-tokens';
import { PeerService } from 'shared/application/http/peer-service.enum';
import type { IInternalHttpClient } from 'shared/application/ports/internal-http-client.port';
import { isValidUuid, type Uuid } from 'shared/domain/value-objects/uuid.vo';
import type {
  InvoiceVoidPaymentPort,
  InvoiceVoidReservation,
} from '../../application/ports/invoice-void-payment.port';

const PAYMENT_REQUEST_TIMEOUT_MS = 5000;
const RESERVE_REJECTIONS = new Map([
  ['INVOICE_HAS_RECEIPTS', 'INVOICE_HAS_RECEIPTS'],
  ['INVOICE_PAYMENT_CLOSING', 'INVOICE_PAYMENT_CLOSING'],
  ['INVOICE_NOT_ISSUED', 'INVOICE_ALREADY_VOIDED'],
  ['IDEMPOTENCY_KEY_REUSED', 'IDEMPOTENCY_KEY_REUSED'],
]);

interface PaymentEnvelope {
  statusCode?: number;
  code?: string;
  data?: { reservationId?: string; status?: string };
}

@Injectable()
export class InvoiceVoidPaymentAdapter implements InvoiceVoidPaymentPort {
  constructor(
    @Inject(INTERNAL_HTTP_DI_TOKEN.CLIENT)
    private readonly client: IInternalHttpClient,
  ) {}

  async reserve(
    invoiceId: Uuid,
    landlordId: Uuid,
    cancellationId: Uuid,
  ): Promise<InvoiceVoidReservation> {
    const result = await this.client.post<PaymentEnvelope>(
      PeerService.PAYMENT,
      `/internal/payments/invoices/${invoiceId}/void-reservation`,
      { landlordId, cancellationId },
      PAYMENT_REQUEST_TIMEOUT_MS,
    );
    if (result.kind !== 'response') return { status: result.kind };

    const { httpStatus, body } = result;
    if (
      httpStatus === 200 &&
      body?.statusCode === 200 &&
      body.code === 'PAYMENT_VOID_RESERVED' &&
      body.data?.status === 'reserved' &&
      isValidUuid(body.data.reservationId)
    ) {
      return { status: 'reserved' };
    }
    const code = body?.code;
    if (httpStatus === 409 && code) {
      const publicCode = RESERVE_REJECTIONS.get(code);
      if (publicCode) return { status: 'denied', code: publicCode };
    }
    if (httpStatus === 404 && code === 'INVOICE_NOT_FOUND') {
      return { status: 'denied', code };
    }
    // An unexpected response may follow a committed reservation.
    return { status: 'uncertain' };
  }

  async complete(
    invoiceId: Uuid,
    cancellationId: Uuid,
    succeeded: boolean,
  ): Promise<boolean> {
    const result = await this.client.post<PaymentEnvelope>(
      PeerService.PAYMENT,
      `/internal/payments/invoices/${invoiceId}/void-completion`,
      { cancellationId, succeeded },
      PAYMENT_REQUEST_TIMEOUT_MS,
    );
    return (
      result.kind === 'response' &&
      result.httpStatus === 200 &&
      result.body?.statusCode === 200 &&
      result.body.code === 'PAYMENT_VOID_COMPLETED' &&
      result.body.data?.status === (succeeded ? 'completed' : 'released')
    );
  }
}
