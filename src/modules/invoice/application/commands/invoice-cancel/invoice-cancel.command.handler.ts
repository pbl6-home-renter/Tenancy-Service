import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { INVOICE_DI_TOKEN } from '../../../invoice.di-token';
import { InvoiceEntity } from '../../../domain/entities/invoice.entity';
import { InvoiceCancelOperation } from '../../../domain/entities/invoice-cancel-operation.entity';
import { InvoiceCancelPhase } from '../../../domain/enums/invoice-cancel-phase.enum';
import { InvoiceStatus } from '../../../domain/enums/invoice-status.enum';
import { InvoiceAlreadyPaidException } from '../../../domain/exceptions/invoice-already-paid.exception';
import { InvoiceAlreadyVoidedException } from '../../../domain/exceptions/invoice-already-voided.exception';
import { InvoiceCancellationFailedException } from '../../../domain/exceptions/invoice-cancellation-failed.exception';
import type { InvoiceCancelOperationRepository } from '../../../domain/repositories/invoice-cancel-operation.repository';
import { InvoiceOwnershipService } from '../../services/invoice-ownership.service';
import { InvoiceCancelService } from '../../services/invoice-cancel.service';
import { InvoiceCancelCommand } from './invoice-cancel.command';
import type { InvoiceCancelResult } from './invoice-cancel.result';

@CommandHandler(InvoiceCancelCommand)
export class InvoiceCancelCommandHandler implements ICommandHandler<
  InvoiceCancelCommand,
  InvoiceCancelResult
> {
  constructor(
    @Inject(UNIT_OF_WORK_DI_TOKEN)
    private readonly unitOfWork: IUnitOfWork,
    private readonly ownership: InvoiceOwnershipService,
    @Inject(INVOICE_DI_TOKEN.CANCEL_OPERATION)
    private readonly operations: InvoiceCancelOperationRepository,
    private readonly cancellation: InvoiceCancelService,
  ) {}

  async execute(command: InvoiceCancelCommand): Promise<InvoiceCancelResult> {
    const prepared = await this.prepare(command);
    if ('status' in prepared) return prepared;

    let operation = prepared;
    if (operation.phase === InvoiceCancelPhase.RESERVING) {
      const attempt = await this.cancellation.reserve(operation);
      operation = attempt.operation;
      if (
        attempt.reservation.status === 'unavailable' &&
        operation.phase === InvoiceCancelPhase.RESERVING &&
        !operation.hasUnresolvedReservations
      ) {
        throw new InvoiceCancellationFailedException('DEPENDENCY_UNAVAILABLE');
      }
    }

    return this.finish(await this.cancellation.complete(operation));
  }

  private prepare(
    command: InvoiceCancelCommand,
  ): Promise<InvoiceCancelResult | InvoiceCancelOperation> {
    return this.unitOfWork.run(async (context) => {
      const { invoiceId, landlordId, requestId, reason } = command;
      const invoice = await this.cancellation.lockInvoice(invoiceId, context);
      await this.ownership.assertLandlord(invoice, landlordId, context);

      let operation = requestId
        ? await this.operations.findById(requestId, context)
        : null;
      if (!operation) {
        if (invoice.status === InvoiceStatus.PENDING) {
          await this.cancellation.voidInvoice(invoice, command, context);
          return this.succeeded(invoice.id, invoice.voidReason!);
        }
        if (invoice.status === InvoiceStatus.PAID)
          throw new InvoiceAlreadyPaidException();
        if (invoice.status === InvoiceStatus.VOID)
          throw new InvoiceAlreadyVoidedException();
        if (!requestId)
          throw new ValidationException(
            'An Idempotency-Key UUID is required for an issued invoice',
          );

        InvoiceEntity.assertVoidReason(reason);
        operation = await this.operations.insertOnce(
          InvoiceCancelOperation.create({
            requestId,
            invoiceId: invoice.id,
            actorId: landlordId,
            reason,
          }),
          context,
        );
      }

      operation.assertMatches(invoice.id, landlordId, reason);
      if (operation.phase === InvoiceCancelPhase.RESERVING) {
        if (invoice.status !== InvoiceStatus.ISSUED) {
          if (operation.hasUnresolvedReservations)
            return this.pending(operation);
          if (invoice.status === InvoiceStatus.PAID)
            throw new InvoiceAlreadyPaidException();
          throw new InvoiceAlreadyVoidedException();
        }
        operation.beginReservation();
        await this.operations.save(operation, context);
      }
      return operation;
    });
  }

  private finish(operation: InvoiceCancelOperation): InvoiceCancelResult {
    if (operation.phase === InvoiceCancelPhase.FAILED) {
      throw new InvoiceCancellationFailedException(operation.failureCode!);
    }
    if (operation.phase === InvoiceCancelPhase.SUCCEEDED) {
      return this.succeeded(operation.invoiceId, operation.reason.trim());
    }
    return this.pending(operation);
  }

  private pending(operation: InvoiceCancelOperation): InvoiceCancelResult {
    return {
      status: 'pending',
      requestId: operation.requestId,
      invoiceStatus:
        operation.phase === InvoiceCancelPhase.VOID_COMMITTED
          ? InvoiceStatus.VOID
          : InvoiceStatus.ISSUED,
    };
  }

  private succeeded(id: Uuid, voidReason: string): InvoiceCancelResult {
    return {
      status: 'succeeded',
      id,
      invoiceStatus: InvoiceStatus.VOID,
      voidReason,
    };
  }
}
