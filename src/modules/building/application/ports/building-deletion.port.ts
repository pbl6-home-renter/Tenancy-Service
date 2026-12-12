import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

export interface BuildingDeletionPort {
  hasActiveContract(
    buildingId: Uuid,
    context?: TransactionContext,
  ): Promise<boolean>;
  softDeleteRoomsAndDraftContracts(
    buildingId: Uuid,
    context: TransactionContext,
  ): Promise<void>;
}
