import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceStatus } from '../../domain/enums/invoice-status.enum';

export enum InvoicePaymentAction {
  READ = 'read',
  CREATE_QR = 'create_qr',
  WRITE = 'write',
}

export interface InvoicePaymentContextRecord {
  invoiceId: Uuid;
  totalAmount: string;
  invoiceStatus: InvoiceStatus;
  landlordId: Uuid;
  issuedTenantIds: Uuid[] | null;
}

export interface InvoicePaymentContext {
  invoiceId: Uuid;
  totalAmount: string;
  invoiceStatus: InvoiceStatus;
  landlordId: Uuid;
  tenantIds: Uuid[];
  tenantSnapshotAvailable: boolean;
}

export interface InvoicePaymentContextPort {
  findById(invoiceId: Uuid): Promise<InvoicePaymentContextRecord | null>;
}
