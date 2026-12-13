import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class RoommateBioRequiredException extends DomainException {
  constructor() {
    super(
      'Visible profiles require a nonempty bio',
      422,
      'ROOMMATE_BIO_REQUIRED',
    );
  }
}
