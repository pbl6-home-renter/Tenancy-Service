export const CONTRACT_AGGREGATE_TYPE = 'Contract';

export const CONTRACT_NOTIFICATION_EVENTS = {
  REQUESTED: 'notification.requested',
} as const;

export const CONTRACT_EVENTS = {
  CREATED: 'contract.created',
  UPDATED: 'contract.updated',
  ACTIVATED: 'contract.activated',
  EXTENDED: 'contract.extended',
  TERMINATED: 'contract.terminated',
} as const;
