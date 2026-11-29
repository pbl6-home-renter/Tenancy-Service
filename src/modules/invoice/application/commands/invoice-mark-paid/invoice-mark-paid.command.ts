import { ICommand } from '@nestjs/cqrs';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

export class InvoiceMarkPaidCommand implements ICommand {
  constructor(
    readonly invoiceId: Uuid,
    readonly landlordId: Uuid,
  ) {}
}
