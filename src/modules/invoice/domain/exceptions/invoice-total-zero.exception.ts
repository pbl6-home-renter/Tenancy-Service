import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class InvoiceTotalZeroException extends DomainException {
  constructor() {
    super(
      'An invoice with zero total cannot be issued',
      422,
      'INVOICE_TOTAL_ZERO',
    );
  }
}
