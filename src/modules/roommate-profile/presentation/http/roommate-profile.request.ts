import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { RoommateProfileSaveInput } from '../../application/commands/roommate-profile-save/roommate-profile-save.command';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class LifestyleRequest {
  @IsOptional()
  @IsBoolean()
  cleanAndTidy?: boolean;

  @IsOptional()
  @IsBoolean()
  earlyBird?: boolean;

  @IsOptional()
  @IsBoolean()
  nightOwl?: boolean;

  @IsOptional()
  @IsBoolean()
  petFriendly?: boolean;

  @IsOptional()
  @IsBoolean()
  smoking?: boolean;

  @IsOptional()
  @IsBoolean()
  cooking?: boolean;

  @IsOptional()
  @IsBoolean()
  guestsAllowed?: boolean;
}

export class RoommateProfileSaveRequest implements RoommateProfileSaveInput {
  @ApiProperty()
  @IsBoolean()
  isVisible: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'ROOMMATE_BIO_TOO_LONG' })
  bio?: string | null;

  @ApiPropertyOptional({ enum: ['male', 'female', 'other'] })
  @IsOptional()
  @IsIn(['male', 'female', 'other'])
  gender?: string | null;
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'ROOMMATE_BIRTH_YEAR_INVALID' })
  @Min(1900, { message: 'ROOMMATE_BIRTH_YEAR_INVALID' })
  @Max(2100, { message: 'ROOMMATE_BIRTH_YEAR_INVALID' })
  birthYear?: number | null;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100, { message: 'ROOMMATE_OCCUPATION_TOO_LONG' })
  occupation?: string | null;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  preferredProvince?: string | null;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  preferredDistrict?: string | null;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  preferredArea?: string | null;
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'ROOMMATE_BUDGET_INVALID' })
  @Min(0, { message: 'ROOMMATE_BUDGET_INVALID' })
  @Max(999_999_999_999_999, { message: 'ROOMMATE_BUDGET_INVALID' })
  budgetMin?: number | null;
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'ROOMMATE_BUDGET_INVALID' })
  @Min(0, { message: 'ROOMMATE_BUDGET_INVALID' })
  @Max(999_999_999_999_999, { message: 'ROOMMATE_BUDGET_INVALID' })
  budgetMax?: number | null;
  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'ROOMMATE_MOVE_IN_DATE_INVALID',
  })
  moveInOn?: string | null;
  @ApiPropertyOptional({ type: LifestyleRequest })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => LifestyleRequest)
  lifestyle?: LifestyleRequest | null;
}

export class RoommateProfileFilter {
  @IsOptional() @IsString() @MaxLength(255) preferredArea?: string;
  @IsOptional() @IsIn(['male', 'female', 'other']) gender?: string;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  budgetMin?: number;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  budgetMax?: number;
  @IsOptional() @IsIn(['noSmoking', 'petFriendly']) lifestyle?:
    'noSmoking' | 'petFriendly';
}

export class RoommateProfileSearchRequest {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pageNo = 1;
  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 20;
  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => RoommateProfileFilter)
  filter?: RoommateProfileFilter;
}
