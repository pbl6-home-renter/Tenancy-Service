import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { CONTRACT_DI_TOKEN } from '../../../contract.di-token';
import { ContractForbiddenException } from '../../../domain/exceptions/contract-forbidden.exception';
import { ContractNotFoundException } from '../../../domain/exceptions/contract-not-found.exception';
import type { ContractReadRepository } from '../../../domain/repositories/contract-read.repository';
import { ContractRepository } from '../../../domain/repositories/contract.repository';
import { ContractMemberRepository } from '../../../domain/repositories/contract-member.repository';
import { ContractDetailResult } from './contract-detail.result';
import { ContractGetByIdQuery } from './contract-get-by-id.query';

@QueryHandler(ContractGetByIdQuery)
export class ContractGetByIdQueryHandler implements IQueryHandler<
  ContractGetByIdQuery,
  ContractDetailResult
> {
  constructor(
    @Inject(CONTRACT_DI_TOKEN.REPOSITORY)
    private readonly contractRepository: ContractRepository,
    @Inject(CONTRACT_DI_TOKEN.MEMBER_REPOSITORY)
    private readonly members: ContractMemberRepository,
    @Inject(CONTRACT_DI_TOKEN.READ_REPOSITORY)
    private readonly contractReadRepository: ContractReadRepository,
  ) {}

  async execute(query: ContractGetByIdQuery): Promise<ContractDetailResult> {
    const contract = await this.contractRepository.findById(query.contractId);
    if (!contract) {
      throw new ContractNotFoundException(query.contractId);
    }
    const { user } = query;
    const isOwner =
      user.role === UserRole.LANDLORD && contract.landlordId === user.id;
    const isTenant =
      user.role === UserRole.TENANT &&
      (contract.tenantId === user.id ||
        (await this.members.existsActiveByContractAndTenant(
          contract.id,
          user.id,
        )));
    if (!isOwner && !isTenant) {
      throw new ContractForbiddenException();
    }
    const roomInfo = await this.contractReadRepository.findRoomBuildingByRoomId(
      contract.roomId,
    );
    if (!roomInfo) {
      throw new ContractNotFoundException(query.contractId);
    }
    return {
      contract,
      ...roomInfo,
    };
  }
}
