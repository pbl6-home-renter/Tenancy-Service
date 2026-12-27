import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { ContractTenantScope } from '../../../application/ports/contract-tenant-read.port';

import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { IsUuid } from 'shared/presentation/validators/is-uuid.decorator';

export class ContractTenantListFilterRequestDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUuid()
  buildingId?: Uuid;
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUuid()
  roomId?: Uuid;
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @Length(1, 200)
  search?: string;
  @ApiPropertyOptional({ enum: ['current', 'history'], default: 'current' })
  @IsOptional()
  @IsIn(['current', 'history'])
  scope?: ContractTenantScope;
}
