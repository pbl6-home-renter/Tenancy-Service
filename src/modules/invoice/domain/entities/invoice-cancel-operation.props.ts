import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { InvoiceCancelPhase } from '../enums/invoice-cancel-phase.enum';

export interface InvoiceCancelOperationProps {
  requestId: Uuid;
  invoiceId: Uuid;
  actorId: Uuid;
  reason: string;
  phase: InvoiceCancelPhase;
  unresolvedReservations: number;
  failureCode: string | null;
}
