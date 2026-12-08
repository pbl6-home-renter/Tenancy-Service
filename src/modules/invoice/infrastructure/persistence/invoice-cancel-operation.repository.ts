import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import type { TransactionContext } from 'shared/domain/repositories/transaction-context';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import {
  TypeOrmTransactionContext,
  withTransaction,
} from 'shared/infrastructure/database/transaction/typeorm-transaction-context';
import type { InvoiceCancelOperation } from '../../domain/entities/invoice-cancel-operation.entity';
import { InvoiceCancelPhase } from '../../domain/enums/invoice-cancel-phase.enum';
import type { InvoiceCancelOperationRepository } from '../../domain/repositories/invoice-cancel-operation.repository';
import type { InvoiceCancelRecoveryScanPort } from '../../application/ports/invoice-cancel-recovery-scan.port';
import { InvoiceCancelOperationTypeormEntity } from './invoice-cancel-operation.typeorm-entity';
import { InvoiceCancelOperationMapper } from './mappers/invoice-cancel-operation.mapper';

@Injectable()
export class TypeOrmInvoiceCancelOperationRepository
  implements InvoiceCancelOperationRepository, InvoiceCancelRecoveryScanPort
{
  constructor(
    @InjectRepository(InvoiceCancelOperationTypeormEntity)
    private readonly repository: Repository<InvoiceCancelOperationTypeormEntity>,
  ) {}

  async findPendingBefore(
    staleBefore: Date,
    limit: number,
  ): Promise<InvoiceCancelOperation[]> {
    const rows = await this.repository.find({
      where: {
        phase: In([
          InvoiceCancelPhase.RESERVING,
          InvoiceCancelPhase.VOID_COMMITTED,
          InvoiceCancelPhase.RELEASE_PENDING,
        ]),
        updatedAt: LessThan(staleBefore),
      },
      order: { updatedAt: 'ASC', requestId: 'ASC' },
      take: limit,
    });
    return rows.map(InvoiceCancelOperationMapper.toDomain);
  }

  async findById(
    requestId: Uuid,
    context?: TransactionContext,
  ): Promise<InvoiceCancelOperation | null> {
    const row = await withTransaction(this.repository, context).findOneBy({
      requestId,
    });
    return row ? InvoiceCancelOperationMapper.toDomain(row) : null;
  }

  async insertOnce(
    operation: InvoiceCancelOperation,
    context: TransactionContext,
  ): Promise<InvoiceCancelOperation> {
    const repository = withTransaction(this.repository, context);
    await repository
      .createQueryBuilder()
      .insert()
      .values(operation.toProps())
      .orIgnore()
      .execute();
    const row = await repository.findOneByOrFail({
      requestId: operation.requestId,
    });
    return InvoiceCancelOperationMapper.toDomain(row);
  }

  async save(
    operation: InvoiceCancelOperation,
    context: TransactionContext,
  ): Promise<void> {
    if (!(context instanceof TypeOrmTransactionContext)) {
      throw new ValidationException(
        'Saving an invoice cancellation operation requires a transaction',
      );
    }
    const { requestId, phase, unresolvedReservations, failureCode } =
      operation.toProps();
    await withTransaction(this.repository, context).update(requestId, {
      phase,
      unresolvedReservations,
      failureCode,
    });
  }

  async delete(_id: Uuid, _context?: TransactionContext): Promise<void> {
    throw new ValidationException(
      'Invoice cancellation operations must be retained for idempotency',
    );
  }
}
