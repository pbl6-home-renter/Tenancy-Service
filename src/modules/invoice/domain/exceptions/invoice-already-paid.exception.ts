import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class InvoiceAlreadyPaidException extends DomainException {
  constructor() {
    super(
      'A paid invoice cannot be changed or cancelled',
      409,
      'INVOICE_ALREADY_PAID',
    );
  }
}
