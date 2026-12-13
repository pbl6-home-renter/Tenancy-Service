import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class RoommateBudgetRangeInvalidException extends DomainException {
  constructor() {
    super('budgetMin cannot exceed budgetMax', 422, 'BUDGET_RANGE_INVALID');
  }
}
