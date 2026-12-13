import { Inject, Injectable } from '@nestjs/common';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { CONTRACT_DI_TOKEN } from 'modules/contract/contract.di-token';
import { ContractMemberRepository } from 'modules/contract/domain/repositories/contract-member.repository';
import { ContractRepository } from 'modules/contract/domain/repositories/contract.repository';
import { INVOICE_DI_TOKEN } from '../../invoice.di-token';
import { InvoiceEntity } from '../../domain/entities/invoice.entity';
import { InvoiceStatus } from '../../domain/enums/invoice-status.enum';
import { InvoiceNotificationRequestedEvent } from '../../domain/events/invoice-notification-requested.event';
import { InvoiceRepository } from '../../domain/repositories/invoice.repository';
import {
  InvoiceIssueFailed,
  InvoiceIssueSucceeded,
} from '../commands/invoice-issue/invoice-issue.result';
import { InvoicePersistenceService } from './invoice-persistence.service';

@Injectable()
export class InvoiceIssueItemService {
  constructor(
    @Inject(INVOICE_DI_TOKEN.REPOSITORY)
    private readonly invoices: InvoiceRepository,
    @Inject(UNIT_OF_WORK_DI_TOKEN)
    private readonly unitOfWork: IUnitOfWork,
    private readonly persistence: InvoicePersistenceService,
    @Inject(CONTRACT_DI_TOKEN.REPOSITORY)
    private readonly contracts: ContractRepository,
    @Inject(CONTRACT_DI_TOKEN.MEMBER_REPOSITORY)
    private readonly members: ContractMemberRepository,
  ) {}
  issue(
    invoiceId: Uuid,
    landlordId: Uuid,
  ): Promise<InvoiceIssueSucceeded | InvoiceIssueFailed> {
    return this.unitOfWork.run(async (context) => {
      const existing = await this.invoices.findById(invoiceId, context);
      if (!existing) return { invoiceId, code: 'INVOICE_NOT_FOUND' };
      // Membership edits and Identity linking lock the parent contract first.
      // Do not acquire phone/member locks or reverse contract -> invoice order.
      const contract = await this.contracts.findByIdForUpdate(
        existing.contractId,
        context,
      );
      if (!contract || contract.landlordId !== landlordId)
        return { invoiceId, code: 'FORBIDDEN' };
      const invoice = await this.invoices.findByIdForUpdate(invoiceId, context);
      if (!invoice) return { invoiceId, code: 'INVOICE_NOT_FOUND' };
      if (invoice.status !== InvoiceStatus.PENDING)
        return { invoiceId, code: 'INVOICE_NOT_PENDING' };
      if (invoice.totalAmount === '0')
        return { invoiceId, code: 'INVOICE_TOTAL_ZERO' };
      const issuedAt = new Date();
      const activeMembers = await this.members.findActiveByContractAt(
        invoice.contractId,
        issuedAt,
        context,
      );
      const recipientUserIds = [
        ...new Set(
          activeMembers
            .filter(
              (member) =>
                member.joinedAt <= issuedAt && member.isActive(issuedAt),
            )
            .flatMap((member) =>
              member.tenantId === null ||
              member.tenantId === contract.landlordId
                ? []
                : [member.tenantId],
            ),
        ),
      ];
      invoice.issue(issuedAt, recipientUserIds);
      const notificationEvents =
        recipientUserIds.length === 0
          ? []
          : [
              new InvoiceNotificationRequestedEvent(
                invoice.id,
                invoice.contractId,
                invoice.period.value,
                recipientUserIds,
                invoice.issuedAt!,
              ),
            ];
      await this.persistence.saveWithEvents(
        invoice,
        context,
        notificationEvents,
      );
      return this.toIssuedResult(invoice);
    });
  }

  private toIssuedResult(invoice: InvoiceEntity): InvoiceIssueSucceeded {
    return {
      id: invoice.id,
      code: invoice.code.value,
      invoiceStatus: InvoiceStatus.ISSUED,
      issuedAt: invoice.issuedAt!.toISOString(),
    };
  }
}
