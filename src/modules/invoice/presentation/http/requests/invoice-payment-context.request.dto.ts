import { IsDefined, IsEnum } from 'class-validator';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { IsUuid } from 'shared/presentation/validators/is-uuid.decorator';
import { InvoicePaymentAction } from '../../../application/ports/invoice-payment-context.port';

export class InvoicePaymentContextRequest {
  @IsDefined()
  @IsUuid()
  actorId: Uuid;

  @IsDefined()
  @IsEnum(InvoicePaymentAction)
  action: InvoicePaymentAction;
}
