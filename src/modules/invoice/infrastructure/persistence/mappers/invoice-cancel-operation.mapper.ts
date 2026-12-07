import { InvoiceCancelOperation } from '../../../domain/entities/invoice-cancel-operation.entity';
import type { InvoiceCancelOperationTypeormEntity } from '../invoice-cancel-operation.typeorm-entity';

export class InvoiceCancelOperationMapper {
  static toDomain(
    row: InvoiceCancelOperationTypeormEntity,
  ): InvoiceCancelOperation {
    return InvoiceCancelOperation.reconstitute(
      {
        requestId: row.requestId,
        invoiceId: row.invoiceId,
        actorId: row.actorId,
        reason: row.reason,
        phase: row.phase,
        unresolvedReservations: row.unresolvedReservations,
        failureCode: row.failureCode,
      },
      row,
    );
  }
}
