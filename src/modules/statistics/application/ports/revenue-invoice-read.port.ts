import { Uuid } from 'shared/domain/value-objects/uuid.vo';

export interface RevenueInvoice {
  invoiceId: Uuid;
  invoiceCode: string;
  period: string;
  totalAmount: string;
  rentAmount: string;
  issuedAt: Date | null;
  dueDate: string | null;
  tenantName: string | null;
  tenantPhone: string | null;
  buildingId: Uuid;
  buildingName: string;
  roomId: Uuid;
  roomName: string;
}

export interface RevenueInvoiceReadPort {
  ownsBuilding(buildingId: Uuid, landlordId: Uuid): Promise<boolean>;
  findIssued(
    landlordId: Uuid,
    from: string,
    to: string,
    buildingId?: Uuid,
  ): Promise<RevenueInvoice[]>;
}

export const REVENUE_INVOICE_READ = Symbol('REVENUE_INVOICE_READ');
