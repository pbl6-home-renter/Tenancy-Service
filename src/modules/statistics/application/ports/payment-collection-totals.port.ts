import { Uuid } from 'shared/domain/value-objects/uuid.vo';

/** Peer shape redeclared locally; Payment owns these ledger totals. */
export interface PaymentCollectionTotals {
  invoiceId: Uuid;
  collectedAmount: string;
  refundedAmount: string;
}

export interface PaymentCollectionTotalsPort {
  getTotals(
    invoiceIds: readonly Uuid[],
  ): Promise<PaymentCollectionTotals[] | null>;
}

export const PAYMENT_COLLECTION_TOTALS = Symbol('PAYMENT_COLLECTION_TOTALS');
