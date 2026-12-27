import { landlordLockedSql } from 'modules/landlord-lock/infrastructure/persistence/landlord-locked.sql';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BuildingTypeormEntity } from 'modules/building/infrastructure/persistence/building.typeorm-entity';
import { RoomTypeormEntity } from 'modules/room/infrastructure/persistence/room.typeorm-entity';
import { OffsetPageQuery } from 'shared/application/pagination/offset-page-query';
import { PaginatedResult } from 'shared/application/pagination/paginated-result';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { applySortingToQueryBuilder } from 'shared/infrastructure/database/pagination/sort.helper';
import {
  ContractListResult,
  ContractMyListResult,
  ContractReadRepository,
  ContractRoomBuildingInfo,
} from '../../domain/repositories/contract-read.repository';
import { ContractListFilter } from '../../domain/repositories/contract.repository';
import { applyContractTenantAccess } from './contract-tenant-access.query';
import { ContractTypeormEntity } from './contract.entity';

type ContractListRaw = Omit<
  ContractListResult,
  'rentPrice' | 'depositAmount'
> & {
  rentPrice: string | number;
  depositAmount: string | number;
};

type ContractMyListRaw = Omit<
  ContractMyListResult,
  'rentPrice' | 'depositAmount'
> & {
  rentPrice: string | number;
  depositAmount: string | number;
};

@Injectable()
export class TypeOrmContractReadRepository implements ContractReadRepository {
  constructor(
    @InjectRepository(ContractTypeormEntity)
    private readonly repository: Repository<ContractTypeormEntity>,
  ) {}

  async findRoomBuildingByRoomId(
    roomId: Uuid,
  ): Promise<ContractRoomBuildingInfo | null> {
    const row = await this.repository.manager
      .createQueryBuilder(RoomTypeormEntity, 'room')
      .innerJoin(
        BuildingTypeormEntity,
        'building',
        'building.id = room.buildingId',
      )
      .select('room.name', 'roomName')
      .addSelect('room.buildingId', 'buildingId')
      .addSelect('building.name', 'buildingName')
      .where('room.id = :roomId', { roomId })
      .getRawOne<ContractRoomBuildingInfo>();
    return row ?? null;
  }

  async findPageByTenant(
    tenantId: Uuid,
    options: OffsetPageQuery<ContractListFilter>,
  ): Promise<PaginatedResult<ContractMyListResult>> {
    const query = this.repository
      .createQueryBuilder('contract')
      .innerJoin(RoomTypeormEntity, 'room', 'room.id = contract.roomId')
      .innerJoin(
        BuildingTypeormEntity,
        'building',
        'building.id = room.buildingId',
      )
      .select('contract.id', 'id')
      .addSelect('contract.roomId', 'roomId')
      .addSelect('room.name', 'roomName')
      .addSelect('room.buildingId', 'buildingId')
      .addSelect('building.name', 'buildingName')
      .addSelect(landlordLockedSql('contract'), 'landlordLocked')
      .addSelect('contract.status', 'status')
      .addSelect('contract.rentPrice', 'rentPrice')
      .addSelect('contract.depositAmount', 'depositAmount')
      .addSelect('contract.startDate', 'startDate')
      .addSelect('contract.endDate', 'endDate')
      .where('contract.isDeleted = false');

    applyContractTenantAccess(query, tenantId);

    if (options.filter?.roomId) {
      query.andWhere('contract.roomId = :roomId', {
        roomId: options.filter.roomId,
      });
    }
    if (options.filter?.status) {
      query.andWhere('contract.status = :status', {
        status: options.filter.status,
      });
    }
    applySortingToQueryBuilder(query, options, {
      whitelist: ['startDate'],
      defaultSort: 'startDate',
      defaultOrder: 'desc',
      alias: 'contract',
    });

    const pageNo = options.pageNo > 0 ? options.pageNo : 1;
    const pageSize = options.pageSize > 0 ? options.pageSize : 20;
    const totalItems = await query.clone().getCount();
    const rows = await query
      .offset((pageNo - 1) * pageSize)
      .limit(pageSize)
      .getRawMany<ContractMyListRaw>();
    const totalPages = Math.ceil(totalItems / pageSize);
    return {
      data: rows.map((row) => ({
        ...row,
        rentPrice: Number(row.rentPrice),
        depositAmount: Number(row.depositAmount),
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

  async findPageByLandlord(
    landlordId: Uuid,
    options: OffsetPageQuery<ContractListFilter>,
  ): Promise<PaginatedResult<ContractListResult>> {
    const query = this.repository
      .createQueryBuilder('contract')
      .innerJoin(RoomTypeormEntity, 'room', 'room.id = contract.roomId')
      .innerJoin(
        BuildingTypeormEntity,
        'building',
        'building.id = room.buildingId',
      )
      .select('contract.id', 'id')
      .addSelect('contract.roomId', 'roomId')
      .addSelect('room.name', 'roomName')
      .addSelect('room.buildingId', 'buildingId')
      .addSelect('building.name', 'buildingName')
      .addSelect('contract.tenantName', 'tenantName')
      .addSelect('contract.tenantPhone', 'tenantPhone')
      .addSelect('contract.status', 'status')
      .addSelect('contract.rentPrice', 'rentPrice')
      .addSelect('contract.depositAmount', 'depositAmount')
      .addSelect('contract.startDate', 'startDate')
      .addSelect('contract.endDate', 'endDate')
      .where('contract.landlordId = :landlordId', { landlordId })
      .andWhere('contract.isDeleted = false');

    if (options.filter?.roomId) {
      query.andWhere('contract.roomId = :roomId', {
        roomId: options.filter.roomId,
      });
    }
    if (options.filter?.buildingId) {
      query.andWhere('room.buildingId = :buildingId', {
        buildingId: options.filter.buildingId,
      });
    }
    if (options.filter?.status) {
      query.andWhere('contract.status = :status', {
        status: options.filter.status,
      });
    }
    const search = options.filter?.search?.trim();
    if (search) {
      query.andWhere(
        "strpos(lower(concat_ws(' ', CAST(contract.id AS text), 'HD-' || left(CAST(contract.id AS text), 6), room.name, contract.tenantName, contract.tenantPhone)), lower(:search)) > 0",
        { search },
      );
    }
    if (options.filter?.expiringWithinDays !== undefined) {
      query.andWhere(
        "contract.status = 'active' AND contract.endDate BETWEEN (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AND (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + CAST(:days AS integer)",
        { days: options.filter.expiringWithinDays },
      );
    }
    if (options.filter?.tenantId) {
      query.andWhere('contract.tenantId = :tenantId', {
        tenantId: options.filter.tenantId,
      });
    }
    applySortingToQueryBuilder(query, options, {
      whitelist: ['createdAt'],
      defaultSort: 'createdAt',
      defaultOrder: 'desc',
      alias: 'contract',
    });

    const pageNo = options.pageNo > 0 ? options.pageNo : 1;
    const pageSize = options.pageSize > 0 ? options.pageSize : 20;
    const totalItems = await query.clone().getCount();
    const rows = await query
      .offset((pageNo - 1) * pageSize)
      .limit(pageSize)
      .getRawMany<ContractListRaw>();
    const totalPages = Math.ceil(totalItems / pageSize);
    return {
      data: rows.map((row) => ({
        ...row,
        rentPrice: Number(row.rentPrice),
        depositAmount: Number(row.depositAmount),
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
