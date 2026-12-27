import { Inject, Injectable, Logger } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { BUILDING_DI_TOKEN } from 'modules/building/building.di-token';
import { BuildingStatus } from 'modules/building/domain/enums/building-status.enum';
import { BuildingNotApprovedException } from 'modules/building/domain/exceptions/building-not-approved.exception';
import { BuildingNotFoundException } from 'modules/building/domain/exceptions/building-not-found.exception';
import { BuildingNotOwnedException } from 'modules/building/domain/exceptions/building-not-owned.exception';
import { BuildingRepository } from 'modules/building/domain/repositories/building.repository';
import {
  MEDIA_LOOKUP_PORT,
  MediaLookupPort,
} from 'modules/media/application/ports/media-lookup.port';
import { DomainException } from 'shared/domain/exceptions/domain.exception';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { Room } from '../../../domain/entities/room.entity';
import { RoomCreateCommand } from './room-create.command';

interface RoomBatchItem {
  index: number;
  room: Room | null;
  errorCode: string | null;
}

@Injectable()
export class RoomBatchCreateService {
  private readonly logger = new Logger(RoomBatchCreateService.name);

  constructor(
    private readonly bus: CommandBus,
    @Inject(BUILDING_DI_TOKEN.REPOSITORY)
    private readonly buildings: BuildingRepository,
    @Inject(MEDIA_LOOKUP_PORT) private readonly media: MediaLookupPort,
  ) {}

  async execute(
    actorId: Uuid,
    buildingId: Uuid,
    commands: (RoomCreateCommand | string)[],
    photoIds: Uuid[],
  ): Promise<RoomBatchItem[]> {
    const building = await this.buildings.findById(buildingId);
    if (!building) throw new BuildingNotFoundException(buildingId);
    if (building.landlordId !== actorId)
      throw new BuildingNotOwnedException(buildingId, actorId);
    if (building.status !== BuildingStatus.APPROVED)
      throw new BuildingNotApprovedException(buildingId);

    if (photoIds.length > 0) {
      const media = await this.media.findMediaByIds(photoIds);
      const uploaded = new Set(
        media
          .filter(
            (item) =>
              item.ownerType === 'building' &&
              item.ownerId === buildingId &&
              item.status === 'uploaded' &&
              ['cover_photo', 'gallery_photo'].includes(item.purpose),
          )
          .map((item) => item.id),
      );
      if (photoIds.some((id) => !uploaded.has(id))) {
        throw new ValidationException(
          'photoMediaIds must be completed listing photos owned by this building',
        );
      }
    }

    const items: RoomBatchItem[] = [];
    for (const [index, command] of commands.entries()) {
      if (typeof command === 'string') {
        items.push({ index, room: null, errorCode: command });
        continue;
      }
      try {
        const room = await this.bus.execute<RoomCreateCommand, Room>(command);
        items.push({ index, room, errorCode: null });
      } catch (error) {
        if (!(error instanceof DomainException)) {
          this.logger.error(
            'Room batch item failed',
            error instanceof Error ? error.stack : undefined,
          );
        }
        items.push({
          index,
          room: null,
          errorCode:
            error instanceof DomainException
              ? error.code
              : 'ROOM_CREATE_FAILED',
        });
      }
    }
    return items;
  }
}
