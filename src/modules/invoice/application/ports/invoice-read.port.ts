import { OffsetPageQuery } from 'shared/application/pagination/offset-page-query';
import { PaginatedResult } from 'shared/application/pagination/paginated-result';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceEntity } from '../../domain/entities/invoice.entity';
import { InvoiceStatus } from '../../domain/enums/invoice-status.enum';

export interface InvoiceListFilter {
  buildingId?: Uuid;
  roomId?: Uuid;
  contractId?: Uuid;
  period?: string;
  status?: InvoiceStatus;
}

export type TenantInvoiceStatus =
  InvoiceStatus.ISSUED | InvoiceStatus.PAID | InvoiceStatus.VOID;

export interface InvoiceMyListFilter {
  status?: TenantInvoiceStatus;
  contractId?: Uuid;
  period?: string;
}

export interface InvoiceMyListView {
  dueDate?: string | null;
  remainingAmount?: string | null;
  landlordLocked: boolean;
  id: Uuid;
  code: string;
  contractId: Uuid;
  roomName: string;
  period: string;
  totalAmount: string;
  invoiceStatus: InvoiceStatus.ISSUED | InvoiceStatus.PAID | InvoiceStatus.VOID;
  paidAt: Date | null;
  issuedAt: Date | null;
}

export interface InvoiceListView {
  id: Uuid;
  code: string;
  contractId: Uuid;
  roomId: Uuid;
  roomName: string;
  tenantName: string | null;
  tenantPhone: string | null;
  period: string;
  totalAmount: string;
  invoiceStatus: InvoiceStatus;
  paidAt: Date | null;
  issuedAt: Date | null;
}

export interface InvoiceDetailView {
  paidAt?: Date | null;
  dueDate?: string | null;
  remainingAmount?: string | null;
  landlordLocked?: boolean;
  invoice: InvoiceEntity;
  landlordId: Uuid;
  roomId: Uuid;
  roomName: string;
  tenantName: string | null;
  tenantPhone: string | null;
}

export interface InvoiceReadPort {
  findPage(
    landlordId: Uuid,
    query: OffsetPageQuery<InvoiceListFilter>,
  ): Promise<PaginatedResult<InvoiceListView>>;
  findById(id: Uuid): Promise<InvoiceDetailView | null>;
  findPageByTenant(
    tenantId: Uuid,
    query: OffsetPageQuery<InvoiceMyListFilter>,
  ): Promise<PaginatedResult<InvoiceMyListView>>;
  findIssuedByIdForTenant(
    id: Uuid,
    tenantId: Uuid,
  ): Promise<InvoiceDetailView | null>;
}
