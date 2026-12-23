import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { RoomNotFoundException } from 'modules/room/domain/exceptions/room-not-found.exception';
import { CONTRACT_DI_TOKEN } from '../../../contract.di-token';
import type {
  ContractReadRepository,
  ContractRoomBuildingInfo,
} from '../../../domain/repositories/contract-read.repository';
import { ContractRoomBuildingQuery } from './contract-room-building.query';

@QueryHandler(ContractRoomBuildingQuery)
export class ContractRoomBuildingQueryHandler implements IQueryHandler<
  ContractRoomBuildingQuery,
  ContractRoomBuildingInfo
> {
  constructor(
    @Inject(CONTRACT_DI_TOKEN.READ_REPOSITORY)
    private readonly contractReadRepository: ContractReadRepository,
  ) {}

  async execute(
    query: ContractRoomBuildingQuery,
  ): Promise<ContractRoomBuildingInfo> {
    const info = await this.contractReadRepository.findRoomBuildingByRoomId(
      query.roomId,
    );
    if (!info) {
      throw new RoomNotFoundException(query.roomId);
    }
    return info;
  }
}
