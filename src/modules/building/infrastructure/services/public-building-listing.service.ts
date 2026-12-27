import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  MEDIA_LOOKUP_PORT,
  MediaLookupPort,
} from 'modules/media/application/ports/media-lookup.port';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { roomPhotoUrls } from 'modules/room/application/room-photo-urls';
import { BuildingEntity } from '../../domain/entities/building.entity';

export interface PublicBuildingListing {
  availableRoomCount: number;
  minRentPrice: number | null;
  coverUrl: string | null;
}

interface ListingRow {
  buildingId: Uuid;
  availableRoomCount: number;
  minRentPrice: string | null;
  roomId: Uuid | null;
  photoMediaIds: Uuid[];
}

@Injectable()
export class PublicBuildingListingService {
  constructor(
    private readonly data: DataSource,
    @Inject(MEDIA_LOOKUP_PORT) private readonly media: MediaLookupPort,
  ) {}

  async find(
    buildings: BuildingEntity[],
  ): Promise<Map<Uuid, PublicBuildingListing>> {
    if (!buildings.length) return new Map();
    const rows = await this.data.query<ListingRow[]>(
      `
      SELECT b.id AS "buildingId", counts.available AS "availableRoomCount", counts.min_price AS "minRentPrice",
             photo.id AS "roomId", coalesce(photo.photo_media_ids, '{}') AS "photoMediaIds"
      FROM buildings b
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS available, min(rent_price) AS min_price FROM rooms
        WHERE building_id = b.id AND NOT is_deleted AND status = 'available'
      ) counts
      LEFT JOIN LATERAL (
        SELECT id, photo_media_ids FROM rooms
        WHERE building_id = b.id AND NOT is_deleted AND status = 'available' AND cardinality(photo_media_ids) > 0
        ORDER BY created_at, id LIMIT 1
      ) photo ON TRUE
      WHERE b.id = ANY($1::uuid[])
    `,
      [buildings.map(({ id }) => id)],
    );
    const media = await this.media
      .findMediaByIds(rows.flatMap((row) => row.photoMediaIds))
      .catch(() => []);
    return new Map(
      rows.map((row) => [
        row.buildingId,
        {
          availableRoomCount: row.availableRoomCount,
          minRentPrice:
            row.minRentPrice === null ? null : Number(row.minRentPrice),
          coverUrl: row.roomId
            ? (roomPhotoUrls(
                row.roomId,
                row.photoMediaIds,
                media,
                row.buildingId,
              )[0] ?? null)
            : null,
        },
      ]),
    );
  }
}
