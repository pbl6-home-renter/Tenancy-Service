import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { OutboxMessage } from 'modules/outbox/domain/entities/outbox-message.entity';
import { OutboxRepository } from 'modules/outbox/domain/repositories/outbox.repository';
import { OUTBOX_DI_TOKEN } from 'modules/outbox/outbox.di-token';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { CONTRACT_DI_TOKEN } from '../../../contract.di-token';
import { ContractEntity } from '../../../domain/entities/contract.entity';
import { ContractLifecycleNotificationRequestedEvent } from '../../../domain/events/contract-lifecycle-notification-requested.event';
import { ContractForbiddenException } from '../../../domain/exceptions/contract-forbidden.exception';
import { ContractNotFoundException } from '../../../domain/exceptions/contract-not-found.exception';
import { SignedFileMissingException } from '../../../domain/exceptions/signed-file-missing.exception';
import { ContractMemberRepository } from '../../../domain/repositories/contract-member.repository';
import { ContractRepository } from '../../../domain/repositories/contract.repository';
import { MediaLookupPort } from '../../ports/media-lookup.port';
import { ContractMemberNotificationSnapshotService } from '../../services/contract-member-notification-snapshot.service';
import { ContractExtendCommand } from './contract-extend.command';

@CommandHandler(ContractExtendCommand)
export class ContractExtendCommandHandler implements ICommandHandler<
  ContractExtendCommand,
  ContractEntity
> {
  constructor(
    @Inject(CONTRACT_DI_TOKEN.REPOSITORY)
    private readonly contractRepository: ContractRepository,
    @Inject(CONTRACT_DI_TOKEN.MEMBER_REPOSITORY)
    private readonly memberRepository: ContractMemberRepository,
    @Inject(CONTRACT_DI_TOKEN.MEDIA_LOOKUP)
    private readonly mediaLookup: MediaLookupPort,
    @Inject(UNIT_OF_WORK_DI_TOKEN)
    private readonly unitOfWork: IUnitOfWork,
    @Inject(OUTBOX_DI_TOKEN.REPOSITORY)
    private readonly outboxRepository: OutboxRepository,
    private readonly notificationSnapshots: ContractMemberNotificationSnapshotService,
  ) {}

  async execute(command: ContractExtendCommand): Promise<ContractEntity> {
    const addendumMediaIds = command.addendumMediaIds ?? [];
    if (addendumMediaIds.length > 0) {
      const media = await this.mediaLookup.findMediaByIds(addendumMediaIds);
      const validIds = new Set(
        media
          .filter(
            (item) =>
              item.ownerType === 'contract' &&
              item.ownerId === command.contractId &&
              item.purpose === 'contract_signed' &&
              item.status === 'uploaded',
          )
          .map((item) => item.id),
      );
      if (validIds.size !== new Set(addendumMediaIds).size) {
        throw new SignedFileMissingException();
      }
    }

    return this.unitOfWork.run(async (context) => {
      const contract = await this.contractRepository.findByIdForUpdate(
        command.contractId,
        context,
      );
      if (!contract) throw new ContractNotFoundException(command.contractId);
      if (contract.landlordId !== command.landlordId) {
        throw new ContractForbiddenException();
      }

      const previousEndDate = contract.endDate;
      contract.extend(command.newEndDate, {
        description: command.description,
        addendumMediaIds: command.addendumMediaIds,
      });

      const members = await this.memberRepository.findActiveByContract(
        contract.id,
        context,
      );
      const recipientUserIds = [
        ...new Set(
          [
            contract.tenantId,
            ...members.map((member) => member.tenantId),
          ].filter(
            (id): id is Uuid => id !== null && id !== command.landlordId,
          ),
        ),
      ];

      await this.contractRepository.save(contract, context);
      const events = [...contract.pullDomainEvents()];
      if (recipientUserIds.length > 0) {
        const snapshot = await this.notificationSnapshots.create(
          contract,
          context,
        );
        events.push(
          new ContractLifecycleNotificationRequestedEvent(
            contract.id,
            recipientUserIds,
            {
              messageKey: 'contract.extended',
              ...snapshot,
              previousEndDate,
              endDate: contract.endDate,
            },
          ),
        );
      }
      await this.outboxRepository.append(
        events.map((event) => OutboxMessage.fromDomainEvent(event)),
        context,
      );
      return contract;
    });
  }
}
