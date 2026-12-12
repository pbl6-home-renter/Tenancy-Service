import { DomainException } from 'shared/domain/exceptions/domain.exception';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

export class BuildingHasActiveContractException extends DomainException {
  constructor(buildingId: Uuid) {
    super(
      `Building "${buildingId}" has an active contract and cannot be deleted`,
      409,
      'BUILDING_HAS_ACTIVE_CONTRACT',
    );
  }
}
