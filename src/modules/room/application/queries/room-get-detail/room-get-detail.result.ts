import { RateItemProps } from 'modules/rate-policy/domain/value-objects/rate-item.vo';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { BuildingStatus } from 'modules/building/domain/enums/building-status.enum';
import { RoomStatus } from '../../../domain/enums/room-status.enum';
import { RoomAmenities } from '../../../domain/value-objects/room-amenities.vo';
import { RoomPublicSearchResult } from '../room-public-search/room-public-search.result';
import { LandlordContact } from '../../ports/landlord-contact.port';

export interface RoomDetailResult extends RoomPublicSearchResult {
  photoUrls: string[];
  createdAt: Date;
  effectiveRatePolicy: {
    source: 'room' | 'building';
    rates: RateItemProps[];
  } | null;
  effectiveBillingSetting: {
    source: 'room' | 'building';
    paymentDueDay: number;
    remindDay: number | null;
    botEnabled: boolean;
  } | null;
  buildingName: string;
  buildingStatus: BuildingStatus | null;
  buildingIsDeleted: boolean | null;
  landlordId: Uuid;
  landlord: LandlordContact | null;
  description: string | null;
  floorNumber: number | null;
  depositAmount: number;
  status: RoomStatus;
  maxOccupancy: number | null;
  amenities: RoomAmenities;
}

export type RoomDetailAccessResult = Pick<
  RoomDetailResult,
  'landlordId' | 'buildingStatus' | 'buildingIsDeleted'
>;
