import { DomainException } from 'shared/domain/exceptions/domain.exception';

import { BuildingStatus } from '../enums/building-status.enum';

export class BuildingResubmitNotRejectedException extends DomainException {
  constructor(id: string, status: BuildingStatus) {
    super(
      `Building "${id}" cannot be resubmitted from status ${status}`,
      409,
      'BUILDING_NOT_REJECTED',
    );
  }
}
