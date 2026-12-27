import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { RoomNotOwnedException } from '../../../domain/exceptions/room-not-owned.exception';
import { RoomNotFoundException } from '../../../domain/exceptions/room-not-found.exception';
import { Room } from '../../../domain/entities/room.entity';
import { RoomRepository } from '../../../domain/repositories/room.repository';
import { ROOM_DI_TOKEN } from '../../../room.di-token';
import { OUTBOX_DI_TOKEN } from 'modules/outbox/outbox.di-token';
import { OutboxRepository } from 'modules/outbox/domain/repositories/outbox.repository';
import { OutboxMessage } from 'modules/outbox/domain/entities/outbox-message.entity';
import { RoomUpdateCommand } from './room-update.command';
import {
  MEDIA_LOOKUP_PORT,
  MediaLookupPort,
} from 'modules/media/application/ports/media-lookup.port';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';

@CommandHandler(RoomUpdateCommand)
export class RoomUpdateCommandHandler implements ICommandHandler<
  RoomUpdateCommand,
  Room
> {
  constructor(
    @Inject(ROOM_DI_TOKEN.REPOSITORY)
    private readonly roomRepository: RoomRepository,
    @Inject(UNIT_OF_WORK_DI_TOKEN)
    private readonly unitOfWork: IUnitOfWork,
    @Inject(OUTBOX_DI_TOKEN.REPOSITORY)
    private readonly outboxRepository: OutboxRepository,
    @Inject(MEDIA_LOOKUP_PORT)
    private readonly mediaLookup: MediaLookupPort,
  ) {}

  async execute(command: RoomUpdateCommand): Promise<Room> {
    const current =
      command.updates.photoMediaIds !== undefined
        ? await this.roomRepository.findById(command.roomId)
        : null;
    if (command.updates.photoMediaIds !== undefined) {
      if (!current) throw new RoomNotFoundException(command.roomId);
      if (current.landlordId !== command.landlordId)
        throw new RoomNotOwnedException(command.roomId, command.landlordId);
      const media = await this.mediaLookup.findMediaByIds(
        command.updates.photoMediaIds,
      );
      const validIds = new Set(
        media
          .filter(
            (item) =>
              ((item.ownerType === 'room' && item.ownerId === command.roomId) ||
                (item.ownerType === 'building' &&
                  item.ownerId === current.buildingId)) &&
              item.status === 'uploaded' &&
              ['cover_photo', 'gallery_photo'].includes(item.purpose),
          )
          .map((item) => item.id),
      );
      if (validIds.size !== new Set(command.updates.photoMediaIds).size) {
        throw new ValidationException(
          'photoMediaIds must be uploaded room photos',
        );
      }
    }

    return this.unitOfWork.run(async (context) => {
      const room = await this.roomRepository.findByIdForUpdate(
        command.roomId,
        context,
      );
      if (!room) {
        throw new RoomNotFoundException(command.roomId);
      }
      if (room.landlordId !== command.landlordId) {
        throw new RoomNotOwnedException(command.roomId, command.landlordId);
      }

      room.update(command.updates);
      await this.roomRepository.save(room, context);
      await this.outboxRepository.append(
        room
          .pullDomainEvents()
          .map((event) => OutboxMessage.fromDomainEvent(event)),
        context,
      );
      return room;
    });
  }
}
