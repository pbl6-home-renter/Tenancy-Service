import { DomainEvent } from 'shared/domain/base/domain-event';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import {
  CONTRACT_AGGREGATE_TYPE,
  CONTRACT_EVENTS,
} from '../constants/contract-event.constants';
import { ContractStatus } from '../enums/contract-status.enum';

export class ContractExtendedEvent implements DomainEvent {
  readonly eventType = CONTRACT_EVENTS.EXTENDED;
  readonly routingKey = CONTRACT_EVENTS.EXTENDED;
  readonly aggregateType = CONTRACT_AGGREGATE_TYPE;
  readonly occurredAt = new Date();

  constructor(
    readonly aggregateId: Uuid,
    readonly roomId: Uuid,
    readonly landlordId: Uuid,
    readonly previousEndDate: string,
    readonly endDate: string,
  ) {}

  get payload(): Record<string, unknown> {
    return {
      id: this.aggregateId,
      roomId: this.roomId,
      landlordId: this.landlordId,
      previousEndDate: this.previousEndDate,
      endDate: this.endDate,
      status: ContractStatus.ACTIVE,
    };
  }
}
