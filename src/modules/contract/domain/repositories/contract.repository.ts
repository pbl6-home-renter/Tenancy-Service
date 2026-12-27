import { BaseRepository } from 'shared/domain/repositories/base.repository';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ContractEntity } from '../entities/contract.entity';
import { ContractStatus } from '../enums/contract-status.enum';
import { TenantPhone } from '../value-objects/tenant-phone.vo';

export interface ContractListFilter {
  search?: string;
  expiringWithinDays?: number;
  roomId?: Uuid;
  buildingId?: Uuid;
  status?: ContractStatus;
  tenantId?: Uuid;
}

export interface ContractRepository extends BaseRepository<ContractEntity> {
  existsBlockingByRoom(
    roomId: Uuid,
    excludedContractId: Uuid | null,
    context?: TransactionContext,
  ): Promise<boolean>;
  linkTenantMany(
    ids: Uuid[],
    tenantId: Uuid,
    context: TransactionContext,
  ): Promise<void>;
  findUnlinkedByPhoneForUpdate(
    phone: TenantPhone,
    context: TransactionContext,
  ): Promise<ContractEntity[]>;
  findById(
    id: Uuid,
    context?: TransactionContext,
  ): Promise<ContractEntity | null>;
  findByIdForUpdate(
    id: Uuid,
    context: TransactionContext,
  ): Promise<ContractEntity | null>;
  findActiveInBuildingPeriod(
    buildingId: Uuid,
    periodStart: string,
    periodEnd: string,
    target?: { roomId?: Uuid; contractId?: Uuid },
  ): Promise<ContractEntity[]>;
  existsActiveByRoom(
    roomId: Uuid,
    context?: TransactionContext,
  ): Promise<boolean>;
}
