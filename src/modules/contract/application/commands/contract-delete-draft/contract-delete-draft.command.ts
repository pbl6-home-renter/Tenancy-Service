import { ICommand } from '@nestjs/cqrs';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

export class ContractDeleteDraftCommand implements ICommand {
  constructor(
    readonly contractId: Uuid,
    readonly landlordId: Uuid,
  ) {}
}
