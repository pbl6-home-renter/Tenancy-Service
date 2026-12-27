import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class BuildingResubmitNoChangesException extends DomainException {
  constructor(id: string) {
    super(
      `Building "${id}" must update details or upload new ownership proof before resubmitting`,
      422,
      'BUILDING_RESUBMIT_NO_CHANGES',
    );
  }
}
