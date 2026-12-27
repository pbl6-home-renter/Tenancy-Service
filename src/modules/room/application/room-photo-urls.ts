import { MediaInfo } from 'modules/media/application/ports/media-lookup.port';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

/** Listing photos may belong to the room or be shared by its building. */
export function roomPhotoUrls(
  roomId: Uuid,
  photoIds: readonly Uuid[],
  media: readonly MediaInfo[],
  buildingId?: Uuid,
): string[] {
  const urls = new Map(
    media
      .filter(
        (item) =>
          ((item.ownerType === 'room' && item.ownerId === roomId) ||
            (item.ownerType === 'building' && item.ownerId === buildingId)) &&
          item.status === 'uploaded' &&
          ['cover_photo', 'gallery_photo'].includes(item.purpose) &&
          item.url &&
          /^https?:\/\//i.test(item.url),
      )
      .map((item) => [item.id, item.url!]),
  );
  return photoIds.flatMap((id) => (urls.has(id) ? [urls.get(id)!] : []));
}
