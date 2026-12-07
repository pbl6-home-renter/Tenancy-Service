import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { InvoiceStatus } from '../../../domain/enums/invoice-status.enum';

export type InvoiceCancelResult =
  | {
      status: 'succeeded';
      id: Uuid;
      invoiceStatus: InvoiceStatus.VOID;
      voidReason: string;
    }
  | {
      status: 'pending';
      requestId: Uuid;
      invoiceStatus: InvoiceStatus.ISSUED | InvoiceStatus.VOID;
    };
