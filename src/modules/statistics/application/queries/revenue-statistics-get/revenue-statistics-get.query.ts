import { IQuery } from '@nestjs/cqrs';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { RevenuePeriodRange } from '../../../domain/value-objects/revenue-period-range.vo';

export const REVENUE_DEBT_SCOPES = ['period', 'range'] as const;
export type RevenueDebtScope = (typeof REVENUE_DEBT_SCOPES)[number];

export class RevenueStatisticsGetQuery implements IQuery {
  constructor(
    readonly landlordId: Uuid,
    readonly range: RevenuePeriodRange,
    readonly buildingId: Uuid | undefined,
    readonly debtPage: number,
    readonly debtPageSize: number,
    readonly debtScope: RevenueDebtScope = 'period',
  ) {}
}
