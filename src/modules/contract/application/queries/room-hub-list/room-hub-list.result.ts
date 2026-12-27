import { TenantInvoiceStatus } from 'modules/invoice/application/ports/invoice-read.port';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

export interface RoomHubInvoice {
  id: Uuid;
  code: string;
  period: string;
  totalAmount: string;
  invoiceStatus: TenantInvoiceStatus;
  dueDate: string | null;
  paidAt: string | null;
  remainingAmount?: string | null;
}

export interface RoomHubListResult {
  landlordId: Uuid;
  photoMediaIds: Uuid[];
  coverPhotoUrl?: string | null;
  landlord?: {
    id: Uuid;
    name: string;
    phone: string | null;
    avatarUrl: string | null;
  } | null;
  currentInvoice: RoomHubInvoice | null;
  activeIssuesCount?: number | null;
  roommatesCount: number;
  contractId: Uuid;
  roomId: Uuid;
  roomName: string;
  area: number | null;
  buildingId: Uuid;
  buildingName: string;
  address: string;
  ward: string;
  province: string;
  rentPrice: number;
  startDate: string;
  endDate: string;
}
