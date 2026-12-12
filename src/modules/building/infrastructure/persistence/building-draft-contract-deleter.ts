import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ContractStatus } from 'modules/contract/domain/enums/contract-status.enum';
import { ContractTypeormEntity } from 'modules/contract/infrastructure/persistence/contract.entity';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { withTransaction } from 'shared/infrastructure/database/transaction/typeorm-transaction-context';
import { BuildingDraftContractDeleterPort } from '../../application/ports/building-draft-contract-deleter.port';

@Injectable()
export class TypeOrmBuildingDraftContractDeleter implements BuildingDraftContractDeleterPort {
  constructor(
    @InjectRepository(ContractTypeormEntity)
    private readonly repository: Repository<ContractTypeormEntity>,
  ) {}

  async softDeleteDrafts(
    buildingId: Uuid,
    context: TransactionContext,
  ): Promise<void> {
    // Include deleted rooms so their drafts cannot survive deletion of the building.
    await withTransaction(this.repository, context)
      .createQueryBuilder()
      .update(ContractTypeormEntity)
      .set({ isDeleted: true, updatedAt: new Date() })
      .where('status = :status AND is_deleted = false', {
        status: ContractStatus.DRAFT,
      })
      .andWhere(
        'room_id IN (SELECT id FROM rooms WHERE building_id = :buildingId)',
        { buildingId },
      )
      .execute();
  }
}
