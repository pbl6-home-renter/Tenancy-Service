import { ApiProperty } from '@nestjs/swagger';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ContractEntity } from '../../../domain/entities/contract.entity';
import { ContractStatus } from '../../../domain/enums/contract-status.enum';

export class ContractExtendResponseDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: Uuid;

  @ApiProperty({ enum: ContractStatus, example: ContractStatus.ACTIVE })
  status: ContractStatus;

  @ApiProperty({ format: 'date' })
  startDate: string;

  @ApiProperty({ format: 'date' })
  endDate: string;

  @ApiProperty({ type: String, nullable: true, maxLength: 500 })
  description: string | null;

  @ApiProperty({ type: [String], format: 'uuid' })
  signedContractMediaIds: Uuid[];

  @ApiProperty({
    type: [String],
    description: 'Authenticated Identity media paths.',
  })
  signedContractMediaUrls: string[];

  static fromDomain(contract: ContractEntity): ContractExtendResponseDto {
    const response = new ContractExtendResponseDto();
    response.id = contract.id;
    response.status = contract.status;
    response.startDate = contract.startDate;
    response.endDate = contract.endDate;
    response.description = contract.description;
    response.signedContractMediaIds = contract.signedContractMediaIds;
    response.signedContractMediaUrls = contract.signedContractMediaIds.map(
      (id) => `/api/v1/media/${id}`,
    );
    return response;
  }
}
