import { InvoiceCancelOperation } from 'modules/invoice/domain/entities/invoice-cancel-operation.entity';
import type { InvoiceCancelOperationRepository } from 'modules/invoice/domain/repositories/invoice-cancel-operation.repository';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';

export function invoiceCancelOperationStub(): InvoiceCancelOperationRepository {
  const records = new Map<Uuid, InvoiceCancelOperation>();
  return {
    findById: async (id) => {
      const operation = records.get(id);
      return operation ? copy(operation) : null;
    },
    insertOnce: async (operation) => {
      const stored = records.get(operation.requestId) ?? copy(operation);
      records.set(stored.requestId, stored);
      return copy(stored);
    },
    save: async (operation) => {
      records.set(operation.requestId, copy(operation));
    },
    delete: async () => {
      throw new ValidationException(
        'Invoice cancellation operations must be retained for idempotency',
      );
    },
  };
}

function copy(operation: InvoiceCancelOperation): InvoiceCancelOperation {
  return InvoiceCancelOperation.reconstitute(operation.toProps(), operation);
}
