import { Inject, Logger } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import type { TransactionContext } from 'shared/domain/repositories/transaction-context';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { CONTRACT_DI_TOKEN } from 'modules/contract/contract.di-token';
import { ContractMemberRepository } from 'modules/contract/domain/repositories/contract-member.repository';
import { INVOICE_DI_TOKEN } from '../../../invoice.di-token';
import { InvoiceEntity } from '../../../domain/entities/invoice.entity';
import { InvoiceCancelPhase } from '../../../domain/enums/invoice-cancel-phase.enum';
import { InvoiceAlreadyPaidException } from '../../../domain/exceptions/invoice-already-paid.exception';
import { InvoiceAlreadyVoidedException } from '../../../domain/exceptions/invoice-already-voided.exception';
import { InvoiceCancellationFailedException } from '../../../domain/exceptions/invoice-cancellation-failed.exception';
import { InvoiceCancelOperation } from '../../../domain/entities/invoice-cancel-operation.entity';
import type { InvoiceCancelOperationRepository } from '../../../domain/repositories/invoice-cancel-operation.repository';
import type {
  InvoiceVoidPaymentPort,
  InvoiceVoidReservation,
} from '../../ports/invoice-void-payment.port';
import { InvoiceStatus } from '../../../domain/enums/invoice-status.enum';
import { InvoiceVoidedNotificationRequestedEvent } from '../../../domain/events/invoice-voided-notification-requested.event';
import { InvoiceNotFoundException } from '../../../domain/exceptions/invoice-not-found.exception';
import { InvoiceRepository } from '../../../domain/repositories/invoice.repository';
import { InvoiceOwnershipService } from '../../services/invoice-ownership.service';
import { InvoicePersistenceService } from '../../services/invoice-persistence.service';
import { InvoiceCancelCommand } from './invoice-cancel.command';
import type { InvoiceCancelResult } from './invoice-cancel.result';

@CommandHandler(InvoiceCancelCommand)
export class InvoiceCancelCommandHandler implements ICommandHandler<
  InvoiceCancelCommand,
  InvoiceCancelResult
> {
  private readonly logger = new Logger(InvoiceCancelCommandHandler.name);

  constructor(
    @Inject(INVOICE_DI_TOKEN.REPOSITORY)
    private readonly invoices: InvoiceRepository,
    @Inject(UNIT_OF_WORK_DI_TOKEN)
    private readonly unitOfWork: IUnitOfWork,
    private readonly ownership: InvoiceOwnershipService,
    private readonly persistence: InvoicePersistenceService,
    @Inject(CONTRACT_DI_TOKEN.MEMBER_REPOSITORY)
    private readonly members: ContractMemberRepository,
    @Inject(INVOICE_DI_TOKEN.CANCEL_OPERATION)
    private readonly operations: InvoiceCancelOperationRepository,
    @Inject(INVOICE_DI_TOKEN.VOID_PAYMENT)
    private readonly payment: InvoiceVoidPaymentPort,
  ) {}

  async execute(command: InvoiceCancelCommand): Promise<InvoiceCancelResult> {
    const prepared = await this.prepare(command);
    if ('status' in prepared) return prepared;

    let operation = prepared;
    if (operation.phase === InvoiceCancelPhase.RESERVING) {
      const reservation = await this.payment.reserve(
        operation.invoiceId,
        operation.actorId,
        operation.requestId,
      );
      if (reservation.status === 'reserved') {
        operation = await this.commitVoid(operation);
      } else {
        operation = await this.recordReservationResponse(
          operation,
          reservation,
        );
        if (
          reservation.status === 'unavailable' &&
          operation.phase === InvoiceCancelPhase.RESERVING &&
          !operation.hasUnresolvedReservations
        ) {
          throw new InvoiceCancellationFailedException(
            'DEPENDENCY_UNAVAILABLE',
          );
        }
      }
    }

    return this.finish(operation);
  }

  private prepare(
    command: InvoiceCancelCommand,
  ): Promise<InvoiceCancelResult | InvoiceCancelOperation> {
    return this.unitOfWork.run(async (context) => {
      const { invoiceId, landlordId, requestId, reason } = command;
      const invoice = await this.lockInvoice(invoiceId, context);
      await this.ownership.assertLandlord(invoice, landlordId, context);

      let operation = requestId
        ? await this.operations.findById(requestId, context)
        : null;
      if (!operation) {
        if (invoice.status === InvoiceStatus.PENDING) {
          await this.voidInvoice(invoice, command, context);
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

  private async recordReservationResponse(
    operation: InvoiceCancelOperation,
    reservation: InvoiceVoidReservation,
  ): Promise<InvoiceCancelOperation> {
    try {
      return await this.updateOperation(
        operation,
        async (current, _invoice, context) => {
          if (reservation.status === 'uncertain') return;
          const denialCode =
            reservation.status === 'denied' ? reservation.code : null;
          if (current.recordDefiniteReservationFailure(denialCode)) {
            await this.operations.save(current, context);
          }
        },
      );
    } catch {
      this.logger.warn(
        `Could not confirm reservation outcome for ${operation.requestId}`,
      );
      return operation;
    }
  }

  private async commitVoid(
    operation: InvoiceCancelOperation,
  ): Promise<InvoiceCancelOperation> {
    try {
      return await this.updateOperation(
        operation,
        async (current, invoice, context) => {
          if (
            invoice.status !== InvoiceStatus.ISSUED ||
            !current.markVoidCommitted()
          )
            return;

          await this.voidInvoice(
            invoice,
            { landlordId: current.actorId, reason: current.reason },
            context,
          );
          await this.operations.save(current, context);
        },
      );
    } catch {
      this.logger.warn(
        `Could not confirm invoice void commit for ${operation.requestId}`,
      );
      return this.fenceRollback(operation);
    }
  }

  private async fenceRollback(
    operation: InvoiceCancelOperation,
  ): Promise<InvoiceCancelOperation> {
    try {
      return await this.updateOperation(
        operation,
        async (current, invoice, context) => {
          // This lock waits for any competing void to commit or roll back. Once the
          // fence commits, every later attempt observes it before changing the invoice.
          if (
            invoice.status === InvoiceStatus.ISSUED &&
            current.markReleasePending()
          ) {
            await this.operations.save(current, context);
          }
        },
      );
    } catch {
      return operation;
    }
  }

  private async finish(
    operation: InvoiceCancelOperation,
  ): Promise<InvoiceCancelResult> {
    if (
      operation.phase === InvoiceCancelPhase.VOID_COMMITTED ||
      operation.phase === InvoiceCancelPhase.RELEASE_PENDING
    ) {
      const phase = operation.phase;
      if (
        await this.payment.complete(
          operation.invoiceId,
          operation.requestId,
          phase === InvoiceCancelPhase.VOID_COMMITTED,
        )
      ) {
        try {
          operation = await this.updateOperation(
            operation,
            async (current, _invoice, context) => {
              if (current.confirmCompletion(phase)) {
                await this.operations.save(current, context);
              }
            },
          );
        } catch {
          this.logger.warn(
            `Could not confirm completion write for ${operation.requestId}`,
          );
        }
      }
    }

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

  private updateOperation(
    operation: InvoiceCancelOperation,
    work: (
      current: InvoiceCancelOperation,
      invoice: InvoiceEntity,
      context: TransactionContext,
    ) => Promise<void>,
  ): Promise<InvoiceCancelOperation> {
    return this.unitOfWork.run(async (context) => {
      const invoice = await this.lockInvoice(operation.invoiceId, context);
      const current = await this.operations.findById(
        operation.requestId,
        context,
      );
      if (!current) throw new Error('Cancellation operation was not found');
      await work(current, invoice, context);
      return current;
    });
  }

  private async lockInvoice(
    invoiceId: Uuid,
    context: TransactionContext,
  ): Promise<InvoiceEntity> {
    const invoice = await this.invoices.findByIdForUpdate(invoiceId, context);
    if (!invoice) throw new InvoiceNotFoundException();
    return invoice;
  }

  private succeeded(id: Uuid, voidReason: string): InvoiceCancelResult {
    return {
      status: 'succeeded',
      id,
      invoiceStatus: InvoiceStatus.VOID,
      voidReason,
    };
  }

  private async voidInvoice(
    invoice: InvoiceEntity,
    command: Pick<InvoiceCancelCommand, 'landlordId' | 'reason'>,
    context: TransactionContext,
  ): Promise<void> {
    const previousStatus = invoice.status;
    invoice.void(command.reason);
    const notificationEvents: InvoiceVoidedNotificationRequestedEvent[] = [];
    if (previousStatus === InvoiceStatus.ISSUED) {
      const activeMembers = await this.members.findActiveByContractAt(
        invoice.contractId,
        invoice.issuedAt!,
        context,
      );
      const recipientUserIds = [
        ...new Set(
          activeMembers
            .filter(
              (member) =>
                member.joinedAt <= invoice.issuedAt! &&
                member.isActive(invoice.issuedAt!),
            )
            .flatMap((member) =>
              member.tenantId === null || member.tenantId === command.landlordId
                ? []
                : [member.tenantId],
            ),
        ),
      ];
      if (recipientUserIds.length > 0)
        notificationEvents.push(
          new InvoiceVoidedNotificationRequestedEvent(
            invoice.id,
            invoice.contractId,
            invoice.period.value,
            invoice.voidReason!,
            recipientUserIds,
            new Date(),
          ),
        );
    }
    await this.persistence.saveWithEvents(invoice, context, notificationEvents);
  }
}
