import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class InvoiceCancellationFailedException extends DomainException {
  constructor(code: string) {
    const status =
      code === 'DEPENDENCY_UNAVAILABLE'
        ? 503
        : code === 'INVOICE_NOT_FOUND'
          ? 404
          : 409;
    super('Invoice cancellation could not be completed', status, code);
  }
}
