import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceStatus } from '../../../domain/enums/invoice-status.enum';
import { InvoicePaymentContext } from '../../../application/ports/invoice-payment-context.port';

export class InvoicePaymentContextResponseDto implements InvoicePaymentContext {
  invoiceId: Uuid;
  totalAmount: string;
  invoiceStatus: InvoiceStatus;
  landlordId: Uuid;
  tenantIds: Uuid[];
  tenantSnapshotAvailable: boolean;
}
