import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoicePaymentAction } from '../../ports/invoice-payment-context.port';

export class InvoicePaymentContextQuery {
  constructor(
    public readonly invoiceId: Uuid,
    public readonly actorId: Uuid,
    public readonly action: InvoicePaymentAction,
  ) {}
}
