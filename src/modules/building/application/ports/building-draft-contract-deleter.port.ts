import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

export interface BuildingDraftContractDeleterPort {
  softDeleteDrafts(
    buildingId: Uuid,
    context: TransactionContext,
  ): Promise<void>;
}
