import { Uuid } from 'shared/domain/value-objects/uuid.vo';

export interface InvoiceMeterReadingInput {
  previousReading: string;
  currentReading: string;
  consumption: string;
  evidenceMediaIds: readonly Uuid[];
}
