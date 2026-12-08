import type { InvoiceCancelOperation } from '../../domain/entities/invoice-cancel-operation.entity';

export interface InvoiceCancelRecoveryScanPort {
  findPendingBefore(
    staleBefore: Date,
    limit: number,
  ): Promise<InvoiceCancelOperation[]>;
}
