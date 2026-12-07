import type { Uuid } from 'shared/domain/value-objects/uuid.vo';

export type InvoiceVoidReservation =
  | { status: 'reserved' | 'uncertain' | 'unavailable' }
  | { status: 'denied'; code: string };

export interface InvoiceVoidPaymentPort {
  reserve(
    invoiceId: Uuid,
    landlordId: Uuid,
    cancellationId: Uuid,
  ): Promise<InvoiceVoidReservation>;

  complete(
    invoiceId: Uuid,
    cancellationId: Uuid,
    succeeded: boolean,
  ): Promise<boolean>;
}
