export enum InvoiceCancelPhase {
  RESERVING = 'reserving',
  VOID_COMMITTED = 'void_committed',
  RELEASE_PENDING = 'release_pending',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
}
