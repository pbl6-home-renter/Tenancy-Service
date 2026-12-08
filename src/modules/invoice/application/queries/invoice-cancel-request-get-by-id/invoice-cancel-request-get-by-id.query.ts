import type { Uuid } from 'shared/domain/value-objects/uuid.vo';

export class InvoiceCancelRequestGetByIdQuery {
  constructor(
    readonly invoiceId: Uuid,
    readonly requestId: Uuid,
    readonly landlordId: Uuid,
  ) {}
}
