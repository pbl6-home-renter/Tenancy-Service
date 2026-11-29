import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class InvoiceNotIssuedException extends DomainException {
  constructor() {
    super(
      'Only an issued invoice can be marked paid',
      409,
      'INVOICE_NOT_ISSUED',
    );
  }
}
