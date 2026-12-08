import { Inject, Injectable, Logger } from '@nestjs/common';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import type { TransactionContext } from 'shared/domain/repositories/transaction-context';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { CONTRACT_DI_TOKEN } from 'modules/contract/contract.di-token';
import type { ContractMemberRepository } from 'modules/contract/domain/repositories/contract-member.repository';
import { INVOICE_DI_TOKEN } from '../../invoice.di-token';
import type { InvoiceEntity } from '../../domain/entities/invoice.entity';
import type { InvoiceCancelOperation } from '../../domain/entities/invoice-cancel-operation.entity';
import { InvoiceCancelPhase } from '../../domain/enums/invoice-cancel-phase.enum';
import { InvoiceStatus } from '../../domain/enums/invoice-status.enum';
import { InvoiceVoidedNotificationRequestedEvent } from '../../domain/events/invoice-voided-notification-requested.event';
import { InvoiceNotFoundException } from '../../domain/exceptions/invoice-not-found.exception';
import type { InvoiceCancelOperationRepository } from '../../domain/repositories/invoice-cancel-operation.repository';
import type { InvoiceRepository } from '../../domain/repositories/invoice.repository';
import type {
  InvoiceVoidPaymentPort,
  InvoiceVoidReservation,
} from '../ports/invoice-void-payment.port';
import { InvoicePersistenceService } from './invoice-persistence.service';

@Injectable()
export class InvoiceCancelService {
  private readonly logger = new Logger(InvoiceCancelService.name);

  constructor(
    @Inject(INVOICE_DI_TOKEN.REPOSITORY)
    private readonly invoices: InvoiceRepository,
    @Inject(UNIT_OF_WORK_DI_TOKEN)
    private readonly unitOfWork: IUnitOfWork,
    private readonly persistence: InvoicePersistenceService,
    @Inject(CONTRACT_DI_TOKEN.MEMBER_REPOSITORY)
    private readonly members: ContractMemberRepository,
    @Inject(INVOICE_DI_TOKEN.CANCEL_OPERATION)
    private readonly operations: InvoiceCancelOperationRepository,
    @Inject(INVOICE_DI_TOKEN.VOID_PAYMENT)
    private readonly payment: InvoiceVoidPaymentPort,
  ) {}

  async recover(
    candidate: InvoiceCancelOperation,
    staleBefore: Date,
  ): Promise<void> {
    let claimed = false;
    const operation = await this.updateOperation(
      candidate,
      async (current, invoice, context) => {
        if (current.isTerminal || current.updatedAt >= staleBefore) return;
        if (
          current.phase === InvoiceCancelPhase.RESERVING &&
          invoice.status === InvoiceStatus.ISSUED
        ) {
          current.beginReservation();
          claimed = true;
        } else {
          claimed = this.canComplete(current, invoice);
        }
        // Move every scanned pending row back in the queue, even when it needs manual resolution.
        await this.operations.save(current, context);
      },
    );
    if (!claimed) {
      if (!operation.isTerminal && operation.updatedAt < staleBefore) {
        this.logger.warn(
          `Recovery waiting for an eligible invoice state for ${operation.requestId}`,
        );
      }
      return;
    }

    const current =
      operation.phase === InvoiceCancelPhase.RESERVING
        ? (await this.reserve(operation)).operation
        : operation;
    const finished = await this.complete(current);
    if (!finished.isTerminal) {
      this.logger.warn(
        `Cancellation recovery remains pending for ${finished.requestId} (${finished.phase})`,
      );
    }
  }

  async reserve(operation: InvoiceCancelOperation): Promise<{
    operation: InvoiceCancelOperation;
    reservation: InvoiceVoidReservation;
  }> {
    const reservation = await this.payment.reserve(
      operation.invoiceId,
      operation.actorId,
      operation.requestId,
    );
    const current =
      reservation.status === 'reserved'
        ? await this.commitVoid(operation)
        : await this.recordReservationResponse(operation, reservation);
    return { operation: current, reservation };
  }

  async complete(
    operation: InvoiceCancelOperation,
  ): Promise<InvoiceCancelOperation> {
    const phase = operation.phase;
    if (
      phase !== InvoiceCancelPhase.VOID_COMMITTED &&
      phase !== InvoiceCancelPhase.RELEASE_PENDING
    ) {
      return operation;
    }

    let eligible = false;
    try {
      operation = await this.updateOperation(
        operation,
        async (current, invoice) => {
          eligible =
            current.phase === phase && this.canComplete(current, invoice);
        },
      );
    } catch {
      this.logger.warn(
        `Could not verify completion preconditions for ${operation.requestId}`,
      );
      return operation;
    }
    if (!eligible) return operation;

    if (
      !(await this.payment.complete(
        operation.invoiceId,
        operation.requestId,
        phase === InvoiceCancelPhase.VOID_COMMITTED,
      ))
    ) {
      return operation;
    }
    try {
      return await this.updateOperation(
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
      return operation;
    }
  }

  private canComplete(
    operation: InvoiceCancelOperation,
    invoice: InvoiceEntity,
  ): boolean {
    return (
      (operation.phase === InvoiceCancelPhase.VOID_COMMITTED &&
        invoice.status === InvoiceStatus.VOID) ||
      (operation.phase === InvoiceCancelPhase.RELEASE_PENDING &&
        invoice.status === InvoiceStatus.ISSUED)
    );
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

  async lockInvoice(
    invoiceId: Uuid,
    context: TransactionContext,
  ): Promise<InvoiceEntity> {
    const invoice = await this.invoices.findByIdForUpdate(invoiceId, context);
    if (!invoice) throw new InvoiceNotFoundException();
    return invoice;
  }

  async voidInvoice(
    invoice: InvoiceEntity,
    command: { landlordId: Uuid; reason: string },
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
