export const BUILDING_AGGREGATE_TYPE = 'Building';

export const BUILDING_EVENTS = {
  CREATED: 'building.created',
  UPDATED: 'building.updated',
  APPROVED: 'building.approved',
  REJECTED: 'building.rejected',
  RESUBMITTED: 'building.resubmitted',
  DELETED: 'building.deleted',
} as const;
