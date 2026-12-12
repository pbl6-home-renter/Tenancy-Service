import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ContractTypeormEntity } from 'modules/contract/infrastructure/persistence/contract.entity';
import { ContractStatus } from 'modules/contract/domain/enums/contract-status.enum';
import { RoomTypeormEntity } from 'modules/room/infrastructure/persistence/room.typeorm-entity';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { withTransaction } from 'shared/infrastructure/database/transaction/typeorm-transaction-context';
import { BuildingActiveContractCheckerPort } from '../../application/ports/building-active-contract-checker.port';

// Avoid importing ContractModule, which already imports BuildingModule.
@Injectable()
export class TypeOrmBuildingActiveContractChecker implements BuildingActiveContractCheckerPort {
  constructor(
    @InjectRepository(ContractTypeormEntity)
    private readonly repository: Repository<ContractTypeormEntity>,
  ) {}

  hasActiveContract(
    buildingId: Uuid,
    context: TransactionContext,
  ): Promise<boolean> {
    return (
      withTransaction(this.repository, context)
        .createQueryBuilder('contract')
        .innerJoin(RoomTypeormEntity, 'room', 'room.id = contract.roomId')
        .where('room.buildingId = :buildingId', { buildingId })
        .andWhere('contract.isDeleted = false')
        // Deleted rooms must not hide legacy contracts that still block deletion.
        .andWhere(
          '(contract.status = :active OR (contract.status = :terminated AND contract.lockTerminationCycleId IS NOT NULL AND contract.handoverCompletedOn IS NULL))',
          {
            active: ContractStatus.ACTIVE,
            terminated: ContractStatus.TERMINATED,
          },
        )
        .getExists()
    );
  }
}
