import type { BaseRepository } from 'shared/domain/repositories/base.repository';
import type { TransactionContext } from 'shared/domain/repositories/transaction-context';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { InvoiceCancelOperation } from '../entities/invoice-cancel-operation.entity';

export interface InvoiceCancelOperationRepository extends BaseRepository<InvoiceCancelOperation> {
  findById(
    requestId: Uuid,
    context?: TransactionContext,
  ): Promise<InvoiceCancelOperation | null>;

  insertOnce(
    operation: InvoiceCancelOperation,
    context: TransactionContext,
  ): Promise<InvoiceCancelOperation>;

  // Transitions use the same invoice row lock as the invoice write.
  save(
    operation: InvoiceCancelOperation,
    context: TransactionContext,
  ): Promise<void>;
}
