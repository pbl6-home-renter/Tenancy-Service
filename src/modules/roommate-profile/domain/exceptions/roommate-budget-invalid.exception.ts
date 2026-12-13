import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class RoommateBudgetInvalidException extends DomainException {
  constructor() {
    super(
      'Budget must be a nonnegative integer',
      422,
      'ROOMMATE_BUDGET_INVALID',
    );
  }
}
