import { DomainEvent } from 'shared/domain/base/domain-event';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

import {
  BUILDING_AGGREGATE_TYPE,
  BUILDING_EVENTS,
} from '../constants/building-event.constants';
import { BuildingStatus } from '../enums/building-status.enum';

export class BuildingResubmittedEvent implements DomainEvent {
  readonly eventType = BUILDING_EVENTS.RESUBMITTED;
  readonly routingKey = BUILDING_EVENTS.RESUBMITTED;
  readonly aggregateType = BUILDING_AGGREGATE_TYPE;
  readonly occurredAt = new Date();

  constructor(
    readonly aggregateId: Uuid,
    readonly landlordId: Uuid,
    readonly resubmittedAt: string,
  ) {}

  get payload(): Record<string, unknown> {
    return {
      id: this.aggregateId,
      landlordId: this.landlordId,
      status: BuildingStatus.PENDING,
      resubmittedAt: this.resubmittedAt,
    };
  }
}
