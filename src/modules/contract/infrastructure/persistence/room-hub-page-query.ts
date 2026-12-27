import { invoiceDueDateSql } from 'modules/invoice/infrastructure/persistence/invoice-due-date.sql';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OffsetPageQuery } from 'shared/application/pagination/offset-page-query';
import { PaginatedResult } from 'shared/application/pagination/paginated-result';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { RoomHubPageQueryPort } from '../../application/ports/room-hub-page-query.port';
import { RoomHubListResult } from '../../application/queries/room-hub-list/room-hub-list.result';
import { ContractStatus } from '../../domain/enums/contract-status.enum';
import { applyContractTenantAccess } from './contract-tenant-access.query';
import { ContractTypeormEntity } from './contract.entity';

@Injectable()
export class TypeOrmRoomHubPageQuery implements RoomHubPageQueryPort {
  constructor(
    @InjectRepository(ContractTypeormEntity)
    private readonly repository: Repository<ContractTypeormEntity>,
  ) {}

  async findPage(
    tenantId: Uuid,
    options: OffsetPageQuery,
  ): Promise<PaginatedResult<RoomHubListResult>> {
    const query = this.repository
      .createQueryBuilder('contract')
      .innerJoin(
        'rooms',
        'room',
        'room.id = contract.roomId AND room.is_deleted = false',
      )
      .innerJoin(
        'buildings',
        'building',
        'building.id = room.building_id AND building.is_deleted = false',
      )
      .select('contract.id', 'contractId')
      .addSelect('room.id', 'roomId')
      .addSelect('room.name', 'roomName')
      .addSelect('room.area', 'area')
      .addSelect('building.id', 'buildingId')
      .addSelect('building.name', 'buildingName')
      .addSelect('building.address', 'address')
      .addSelect('building.ward', 'ward')
      .addSelect('building.province', 'province')
      .addSelect('contract.rentPrice', 'rentPrice')
      .addSelect('contract.startDate', 'startDate')
      .addSelect('contract.endDate', 'endDate')
      .addSelect('contract.landlordId', 'landlordId')
      .addSelect('room.photo_media_ids', 'photoMediaIds')
      .addSelect(
        `(SELECT count(*)::int FROM contract_members member
        WHERE member.contract_id = contract.id AND NOT member.is_deleted
          AND member.tenant_id IS DISTINCT FROM :viewerId
          AND member.joined_at <= (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
          AND (member.left_at IS NULL OR member.left_at > (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date))`,
        'roommatesCount',
      )
      .addSelect(
        `(SELECT json_build_object('id', i.id, 'code', i.code, 'period', i.period,
        'totalAmount', i.total_amount::text, 'invoiceStatus', i.status, 'paidAt', i.paid_at,
        'dueDate', ${invoiceDueDateSql('i.period', 'room', 'contract.landlord_id')})
        FROM invoices i WHERE i.contract_id = contract.id AND NOT i.is_deleted
          AND i.status IN ('issued', 'paid', 'void')
          AND (i.issued_tenant_ids IS NULL OR :viewerId = ANY(i.issued_tenant_ids))
        ORDER BY i.period DESC, i.issued_at DESC NULLS LAST, i.id LIMIT 1)`,
        'currentInvoice',
      )
      .setParameter('viewerId', tenantId)
      .where('contract.isDeleted = false')
      .andWhere('contract.status = :status', { status: ContractStatus.ACTIVE });
    applyContractTenantAccess(query, tenantId);
    query
      .orderBy('contract.startDate', 'DESC')
      .addOrderBy('contract.id', 'ASC');
    const { pageNo, pageSize } = options;
    const totalItems = await query.clone().getCount();
    const rows = await query
      .offset((pageNo - 1) * pageSize)
      .limit(pageSize)
      .getRawMany<
        Omit<RoomHubListResult, 'area' | 'rentPrice'> & {
          area: string | number | null;
          rentPrice: string | number;
        }
      >();
    const totalPages = Math.ceil(totalItems / pageSize);
    return {
      data: rows.map((row) => ({
        ...row,
        area: row.area === null ? null : Number(row.area),
        rentPrice: Number(row.rentPrice),
      })),
      pagination: {
        type: 'offset',
        pageNo,
        pageSize,
        totalItems,
        totalPages,
        hasNextPage: pageNo < totalPages,
        hasPreviousPage: pageNo > 1,
      },
    };
  }
}
