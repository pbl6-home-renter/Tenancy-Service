import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import {
  RevenueInvoice,
  RevenueInvoiceReadPort,
} from '../../application/ports/revenue-invoice-read.port';

@Injectable()
export class RevenueInvoiceReadAdapter implements RevenueInvoiceReadPort {
  constructor(private readonly dataSource: DataSource) {}

  async ownsBuilding(buildingId: Uuid, landlordId: Uuid): Promise<boolean> {
    const rows = await this.dataSource.query<{ id: string }[]>(
      'SELECT id FROM buildings WHERE id = $1 AND landlord_id = $2',
      [buildingId, landlordId],
    );
    return rows.length === 1;
  }

  findIssued(
    landlordId: Uuid,
    from: string,
    to: string,
    buildingId?: Uuid,
  ): Promise<RevenueInvoice[]> {
    // Keep historical invoices even when a room, contract or building was archived later.
    return this.dataSource.query<RevenueInvoice[]>(
      `
      SELECT i.id AS "invoiceId", i.code AS "invoiceCode", i.period,
             i.total_amount::text AS "totalAmount",
             b.id AS "buildingId", b.name AS "buildingName",
             r.id AS "roomId", r.name AS "roomName"
      FROM invoices i
      JOIN contracts c ON c.id = i.contract_id
      JOIN rooms r ON r.id = c.room_id
      JOIN buildings b ON b.id = r.building_id
      WHERE i.status = 'issued' AND i.is_deleted = false
        AND c.landlord_id = $1 AND b.landlord_id = $1
        AND i.period >= $2 AND i.period <= $3
        AND ($4::uuid IS NULL OR b.id = $4::uuid)
      ORDER BY i.period, i.id`,
      [landlordId, from, to, buildingId ?? null],
    );
  }
}
