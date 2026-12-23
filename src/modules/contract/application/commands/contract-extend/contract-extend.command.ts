import { ICommand } from '@nestjs/cqrs';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

export class ContractExtendCommand implements ICommand {
  constructor(
    public readonly contractId: Uuid,
    public readonly landlordId: Uuid,
    public readonly newEndDate: string,
    public readonly description?: string | null,
    public readonly addendumMediaIds?: Uuid[],
  ) {}
}
