import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { RoomDetailResult } from '../../../application/queries/room-get-detail/room-get-detail.result';
import { GenderPolicy } from '../../../domain/enums/gender-policy.enum';
import { RoomStatus } from '../../../domain/enums/room-status.enum';
import { RoomAmenities } from '../../../domain/value-objects/room-amenities.vo';

export class RoomLandlordResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  phone: string;
}

export class RoomDetailResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: [String], format: 'uuid' })
  photoMediaIds: string[];

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;

  @ApiProperty()
  isFavorited: boolean;

  @ApiProperty({ format: 'uuid' })
  buildingId: string;

  @ApiProperty()
  buildingName: string;

  @ApiProperty()
  address: string;

  @ApiProperty()
  ward: string;

  @ApiProperty()
  province: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ type: 'string', nullable: true })
  description: string | null;

  @ApiPropertyOptional({ type: 'string', nullable: true })
  area: string | null;

  @ApiPropertyOptional({ type: 'integer', nullable: true })
  floorNumber: number | null;

  @ApiProperty({ minimum: 0 })
  rentPrice: number;

  @ApiProperty({ minimum: 0 })
  depositAmount: number;

  @ApiProperty({ enum: RoomStatus })
  status: RoomStatus;

  @ApiPropertyOptional({ type: 'integer', nullable: true })
  maxOccupancy: number | null;

  @ApiProperty({ enum: GenderPolicy })
  genderPolicy: GenderPolicy;

  @ApiProperty({ type: Object })
  amenities: RoomAmenities;

  @ApiProperty({ type: [String] })
  photoUrls: string[] = [];

  @ApiProperty({ type: RoomLandlordResponseDto })
  landlord: RoomLandlordResponseDto;

  @ApiPropertyOptional({ type: Object, nullable: true })
  currentContract: {
    id: string;
    contractCode: string;
    startDate: string;
    endDate: string;
    status: string;
  } | null = null;

  @ApiProperty({ type: [Object] })
  currentMembers: {
    id: string;
    name: string;
    phone: string | null;
    avatarUrl: string | null;
    isRepresentative: boolean;
  }[] = [];

  @ApiPropertyOptional({ type: Object, nullable: true })
  latestMeterReadings: {
    electricity: string | null;
    water: string | null;
    recordedAt: string | null;
  } | null = null;

  @ApiPropertyOptional({ type: Object, nullable: true })
  effectiveRatePolicySummary: {
    electricity: string;
    water: string;
  } | null = null;

  @ApiProperty({ type: Object, nullable: true })
  effectiveRatePolicy: RoomDetailResult['effectiveRatePolicy'];

  @ApiProperty({ type: Object, nullable: true })
  effectiveBillingSetting: RoomDetailResult['effectiveBillingSetting'];

  static fromReadModel(room: RoomDetailResult): RoomDetailResponseDto {
    if (!room.landlord)
      throw new Error('Room detail requires resolved landlord contact');
    const response = new RoomDetailResponseDto();
    response.id = room.id;
    response.photoMediaIds = room.photoMediaIds;
    response.createdAt = room.createdAt;
    response.isFavorited = room.isFavorited;
    response.buildingId = room.buildingId;
    response.buildingName = room.buildingName;
    response.address = room.address;
    response.ward = room.ward;
    response.province = room.province;
    response.name = room.name;
    response.description = room.description;
    response.area = room.area;
    response.floorNumber = room.floorNumber;
    response.rentPrice = room.rentPrice;
    response.depositAmount = room.depositAmount;
    response.status = room.status;
    response.maxOccupancy = room.maxOccupancy;
    response.genderPolicy = room.genderPolicy;
    response.amenities = room.amenities;
    response.photoUrls = room.photoUrls;
    response.landlord = room.landlord;
    // TODO(contract): Populate the active contract and current contract members.
    response.effectiveRatePolicy = room.effectiveRatePolicy;
    response.effectiveBillingSetting = room.effectiveBillingSetting;
    // TODO(billing): Populate the latest meter readings.
    return response;
  }
}
