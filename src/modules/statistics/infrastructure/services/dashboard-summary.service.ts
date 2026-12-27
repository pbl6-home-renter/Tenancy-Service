import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { INTERNAL_HTTP_DI_TOKEN } from 'shared/application/di-tokens';
import { PeerService } from 'shared/application/http/peer-service.enum';
import { IInternalHttpClient } from 'shared/application/ports/internal-http-client.port';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import {
  PAYMENT_COLLECTION_TOTALS,
  PaymentCollectionTotalsPort,
} from '../../application/ports/payment-collection-totals.port';
import { IssueCountsService } from './issue-counts.service';

interface DashboardTenancyCounts {
  buildings: {
    active: number;
    pending: number;
    rejected: number;
    empty: number;
  };
  rooms: { total: number; rented: number };
  contracts: {
    active: number;
    draft: number;
    suspended: number;
    overdue: number;
    expiringIn30Days: number;
  };
  pending: number;
  issued: { id: Uuid; totalAmount: string }[];
  contractIds: Uuid[];
}

export interface DashboardSummary {
  buildings: DashboardTenancyCounts['buildings'];
  rooms: DashboardTenancyCounts['rooms'];
  contracts: DashboardTenancyCounts['contracts'];
  invoices: { pending: number; unpaid: number | null };
  issues: { open: number; urgent: number } | null;
  hasReceivingAccount: boolean | null;
}

@Injectable()
export class DashboardSummaryService {
  constructor(
    private readonly data: DataSource,
    private readonly issues: IssueCountsService,
    @Inject(PAYMENT_COLLECTION_TOTALS)
    private readonly collections: PaymentCollectionTotalsPort,
    @Inject(INTERNAL_HTTP_DI_TOKEN.CLIENT)
    private readonly peer: IInternalHttpClient,
  ) {}

  async get(landlordId: Uuid): Promise<DashboardSummary> {
    const local = await this.readTenancyCounts(landlordId);
    const [totals, issues, account] = await Promise.all([
      this.collections.getTotals(local.issued.map(({ id }) => id)),
      this.issues.get(local.contractIds),
      this.peer
        .get<{ exists: boolean }>(
          PeerService.PAYMENT,
          `/internal/payments/receiving-accounts/${landlordId}/exists`,
        )
        .catch(() => null),
    ]);

    const collected = new Map(
      totals?.map((item) => [item.invoiceId, item.collectedAmount]),
    );
    let open = 0;
    let urgent = 0;
    for (const counts of issues?.values() ?? []) {
      open += counts.open;
      urgent += counts.urgent;
    }
    return {
      buildings: local.buildings,
      rooms: local.rooms,
      contracts: local.contracts,
      invoices: {
        pending: local.pending,
        unpaid:
          totals === null
            ? null
            : local.issued.filter(
                (invoice) =>
                  BigInt(collected.get(invoice.id)!) <
                  BigInt(invoice.totalAmount),
              ).length,
      },
      issues: issues === null ? null : { open, urgent },
      hasReceivingAccount:
        typeof account?.exists === 'boolean' ? account.exists : null,
    };
  }

  private async readTenancyCounts(
    landlordId: Uuid,
  ): Promise<DashboardTenancyCounts> {
    const [result] = await this.data.query<DashboardTenancyCounts[]>(
      `
      WITH owned_buildings AS (
        SELECT id, status FROM buildings WHERE landlord_id = $1 AND NOT is_deleted
      ), owned_rooms AS (
        SELECT rooms.id, building_id, rooms.status FROM rooms
        JOIN owned_buildings ON owned_buildings.id = rooms.building_id
        WHERE rooms.landlord_id = $1 AND NOT rooms.is_deleted
      ), owned_contracts AS (
        SELECT contracts.id, contracts.status, end_date
        FROM contracts JOIN owned_rooms ON owned_rooms.id = contracts.room_id
        WHERE contracts.landlord_id = $1 AND NOT contracts.is_deleted
      ), owned_invoices AS (
        SELECT id, status, total_amount FROM invoices WHERE NOT is_deleted AND contract_id IN (SELECT id FROM owned_contracts)
      ), today AS (SELECT (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS date)
      SELECT
        (SELECT json_build_object(
          'active', count(*) FILTER (WHERE status = 'approved'),
          'pending', count(*) FILTER (WHERE status = 'pending'),
          'rejected', count(*) FILTER (WHERE status = 'rejected'),
          'empty', count(*) FILTER (WHERE status = 'approved' AND NOT EXISTS (SELECT 1 FROM owned_rooms WHERE building_id = owned_buildings.id))
        ) FROM owned_buildings) AS buildings,
        (SELECT json_build_object('total', count(*), 'rented', count(*) FILTER (WHERE status = 'occupied')) FROM owned_rooms) AS rooms,
        (SELECT json_build_object(
          'active', count(*) FILTER (WHERE status = 'active'),
          'draft', count(*) FILTER (WHERE status = 'draft'),
          'suspended', count(*) FILTER (WHERE status::text = 'suspended'),
          'overdue', count(*) FILTER (WHERE status = 'active' AND end_date < today.date),
          'expiringIn30Days', count(*) FILTER (WHERE status = 'active' AND end_date BETWEEN today.date AND today.date + 30)
        ) FROM owned_contracts CROSS JOIN today) AS contracts,
        (SELECT count(*)::int FROM owned_invoices WHERE status = 'pending') AS pending,
        (SELECT coalesce(json_agg(json_build_object('id', id, 'totalAmount', total_amount::text)), '[]'::json) FROM owned_invoices WHERE status = 'issued') AS issued,
        ARRAY(SELECT id FROM owned_contracts) AS "contractIds"
    `,
      [landlordId],
    );
    return result;
  }
}
