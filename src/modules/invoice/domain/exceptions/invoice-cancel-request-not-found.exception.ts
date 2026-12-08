import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class InvoiceCancelRequestNotFoundException extends DomainException {
  constructor() {
    super(
      'Invoice cancellation request not found',
      404,
      'CANCELLATION_REQUEST_NOT_FOUND',
    );
  }
}
