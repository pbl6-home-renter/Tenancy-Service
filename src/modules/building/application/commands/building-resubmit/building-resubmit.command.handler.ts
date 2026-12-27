import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';

import {
  MEDIA_LOOKUP_PORT,
  MediaInfo,
  MediaLookupPort,
} from 'modules/media/application/ports/media-lookup.port';
import { OutboxMessage } from 'modules/outbox/domain/entities/outbox-message.entity';
import { OutboxRepository } from 'modules/outbox/domain/repositories/outbox.repository';
import { OUTBOX_DI_TOKEN } from 'modules/outbox/outbox.di-token';

import { BUILDING_DI_TOKEN } from '../../../building.di-token';
import { BuildingEntity } from '../../../domain/entities/building.entity';
import { BuildingStatus } from '../../../domain/enums/building-status.enum';
import { BuildingPendingReviewNotificationRequestedEvent } from '../../../domain/events/building-pending-review-notification-requested.event';
import { BuildingNotFoundException } from '../../../domain/exceptions/building-not-found.exception';
import { BuildingNotOwnedException } from '../../../domain/exceptions/building-not-owned.exception';
import { BuildingResubmitNoChangesException } from '../../../domain/exceptions/building-resubmit-no-changes.exception';
import { BuildingResubmitNotRejectedException } from '../../../domain/exceptions/building-resubmit-not-rejected.exception';
import { BuildingRepository } from '../../../domain/repositories/building.repository';
import { BuildingNotificationRecipientReader } from '../../ports/building-notification-recipient-reader.port';
import { BuildingResubmitCommand } from './building-resubmit.command';

@CommandHandler(BuildingResubmitCommand)
export class BuildingResubmitCommandHandler implements ICommandHandler<
  BuildingResubmitCommand,
  BuildingEntity
> {
  constructor(
    @Inject(BUILDING_DI_TOKEN.REPOSITORY)
    private readonly buildingRepository: BuildingRepository,
    @Inject(UNIT_OF_WORK_DI_TOKEN)
    private readonly unitOfWork: IUnitOfWork,
    @Inject(OUTBOX_DI_TOKEN.REPOSITORY)
    private readonly outboxRepository: OutboxRepository,
    @Inject(BUILDING_DI_TOKEN.NOTIFICATION_RECIPIENT_READER)
    private readonly notificationRecipients: BuildingNotificationRecipientReader,
    @Inject(MEDIA_LOOKUP_PORT)
    private readonly mediaLookup: MediaLookupPort,
  ) {}

  async execute(command: BuildingResubmitCommand): Promise<BuildingEntity> {
    const [recipients, ownerMedia] = await Promise.all([
      this.notificationRecipients.findForLandlord(command.landlordId),
      this.mediaLookup.findMediaByOwner('building', command.buildingId),
    ]);

    return this.unitOfWork.run(async (context) => {
      const building = await this.buildingRepository.findByIdForUpdate(
        command.buildingId,
        context,
      );
      if (!building) {
        throw new BuildingNotFoundException(command.buildingId);
      }
      if (building.landlordId !== command.landlordId) {
        throw new BuildingNotOwnedException(
          command.buildingId,
          command.landlordId,
        );
      }
      if (building.status !== BuildingStatus.REJECTED) {
        throw new BuildingResubmitNotRejectedException(
          building.id,
          building.status,
        );
      }

      this.assertUpdatedSinceReview(building, ownerMedia);

      building.resubmit();
      const events = building.pullDomainEvents();
      if (recipients && recipients.adminIds.length > 0) {
        events.push(
          new BuildingPendingReviewNotificationRequestedEvent(
            building.id,
            building.name,
            recipients.landlordName,
            recipients.adminIds,
          ),
        );
      }

      await this.buildingRepository.save(building, context);
      await this.outboxRepository.append(
        events.map((event) => OutboxMessage.fromDomainEvent(event)),
        context,
      );
      return building;
    });
  }

  private assertUpdatedSinceReview(
    building: BuildingEntity,
    ownerMedia: readonly MediaInfo[],
  ): void {
    const reviewedAt = building.reviewedAt;
    if (!reviewedAt) return;

    const reviewedAtMs = reviewedAt.getTime();
    const infoUpdated = building.updatedAt.getTime() > reviewedAtMs;
    const hasNewOwnershipProof = ownerMedia.some(
      (item) =>
        item.purpose === 'ownership_proof' &&
        item.status === 'uploaded' &&
        this.parseTimestamp(item.updatedAt ?? item.createdAt) > reviewedAtMs,
    );

    if (!infoUpdated && !hasNewOwnershipProof) {
      throw new BuildingResubmitNoChangesException(building.id);
    }
  }

  private parseTimestamp(value: string | undefined): number {
    if (!value) return 0;
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
}
