import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class RoommateMoveInDateInvalidException extends DomainException {
  constructor() {
    super(
      'moveInOn must be a calendar date',
      422,
      'ROOMMATE_MOVE_IN_DATE_INVALID',
    );
  }
}
