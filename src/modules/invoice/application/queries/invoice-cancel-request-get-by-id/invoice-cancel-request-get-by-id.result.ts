import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { InvoiceStatus } from '../../../domain/enums/invoice-status.enum';

export interface InvoiceCancelRequestGetByIdResult {
  requestId: Uuid;
  status: 'pending' | 'succeeded' | 'failed';
  invoiceStatus: InvoiceStatus.ISSUED | InvoiceStatus.VOID;
  failureCode?: string | null;
}
