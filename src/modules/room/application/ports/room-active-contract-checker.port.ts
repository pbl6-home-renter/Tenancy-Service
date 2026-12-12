import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

/** Read-only check and draft-contract cleanup used when deleting/resetting a room (P2-D50). */
export interface RoomActiveContractCheckerPort {
  hasActiveContract(
    roomId: Uuid,
    context?: TransactionContext,
  ): Promise<boolean>;
  softDeleteDraftContracts?(
    roomId: Uuid,
    context: TransactionContext,
  ): Promise<void>;
}
