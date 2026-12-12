import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { withTransaction } from 'shared/infrastructure/database/transaction/typeorm-transaction-context';
import { ContractStatus } from 'modules/contract/domain/enums/contract-status.enum';
import { ContractTypeormEntity } from 'modules/contract/infrastructure/persistence/contract.entity';
import { RoomTypeormEntity } from 'modules/room/infrastructure/persistence/room.typeorm-entity';
import { BuildingDeletionPort } from '../../application/ports/building-deletion.port';

/**
 * Coordinates contract guard and cascading soft-delete for rooms and draft contracts
 * within the same database transaction to avoid circular module imports with ContractModule.
 */
@Injectable()
export class TypeOrmBuildingDeletionAdapter implements BuildingDeletionPort {
  constructor(
    @InjectRepository(RoomTypeormEntity)
    private readonly roomRepository: Repository<RoomTypeormEntity>,
    @InjectRepository(ContractTypeormEntity)
    private readonly contractRepository: Repository<ContractTypeormEntity>,
  ) {}

  async hasActiveContract(
    buildingId: Uuid,
    context?: TransactionContext,
  ): Promise<boolean> {
    if (context) {
      // Lock all non-deleted rooms of the building in deterministic order so a concurrent
      // contract activation on any room cannot race with building deletion.
      await withTransaction(this.roomRepository, context)
        .createQueryBuilder('room')
        .select('room.id')
        .where('room.buildingId = :buildingId AND room.isDeleted = false', {
          buildingId,
        })
        .orderBy('room.id', 'ASC')
        .setLock('pessimistic_write')
        .getMany();
    }

    return withTransaction(this.contractRepository, context)
      .createQueryBuilder('contract')
      .innerJoin(RoomTypeormEntity, 'room', 'room.id = contract.roomId')
      .where('room.buildingId = :buildingId AND contract.isDeleted = false', {
        buildingId,
      })
      .andWhere(
        '(contract.status IN (:...statuses) OR (contract.status = :terminated AND contract.lockTerminationCycleId IS NOT NULL AND contract.handoverCompletedOn IS NULL))',
        {
          statuses: [ContractStatus.ACTIVE],
          terminated: ContractStatus.TERMINATED,
        },
      )
      .getExists();
  }

  async softDeleteRoomsAndDraftContracts(
    buildingId: Uuid,
    context: TransactionContext,
  ): Promise<void> {
    const rooms = await withTransaction(this.roomRepository, context).find({
      select: { id: true },
      where: { buildingId, isDeleted: false },
    });
    const roomIds = rooms.map((room) => room.id);
    if (roomIds.length === 0) return;

    await withTransaction(this.contractRepository, context).update(
      {
        roomId: In(roomIds),
        isDeleted: false,
        status: In([ContractStatus.DRAFT, ContractStatus.SIGNED]),
      },
      { isDeleted: true },
    );

    await withTransaction(this.roomRepository, context).update(
      { id: In(roomIds), isDeleted: false },
      { isDeleted: true },
    );
  }
}
