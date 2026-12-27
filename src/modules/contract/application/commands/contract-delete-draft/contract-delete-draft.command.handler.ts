import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { CONTRACT_DI_TOKEN } from '../../../contract.di-token';
import { ContractStatus } from '../../../domain/enums/contract-status.enum';
import { ContractForbiddenException } from '../../../domain/exceptions/contract-forbidden.exception';
import { ContractNotDraftException } from '../../../domain/exceptions/contract-not-draft.exception';
import { ContractNotFoundException } from '../../../domain/exceptions/contract-not-found.exception';
import { ContractRepository } from '../../../domain/repositories/contract.repository';
import { ContractDeleteDraftCommand } from './contract-delete-draft.command';

@CommandHandler(ContractDeleteDraftCommand)
export class ContractDeleteDraftCommandHandler implements ICommandHandler<
  ContractDeleteDraftCommand,
  void
> {
  constructor(
    @Inject(CONTRACT_DI_TOKEN.REPOSITORY)
    private readonly contracts: ContractRepository,
    @Inject(UNIT_OF_WORK_DI_TOKEN) private readonly unitOfWork: IUnitOfWork,
  ) {}

  execute(command: ContractDeleteDraftCommand): Promise<void> {
    return this.unitOfWork.run(async (context) => {
      const contract = await this.contracts.findByIdForUpdate(
        command.contractId,
        context,
      );
      if (!contract) throw new ContractNotFoundException(command.contractId);
      if (contract.landlordId !== command.landlordId)
        throw new ContractForbiddenException();
      if (contract.status !== ContractStatus.DRAFT)
        throw new ContractNotDraftException(contract.id);
      await this.contracts.delete(contract.id, context);
    });
  }
}
