import { breakdownTransformer } from 'modules/invoice/infrastructure/persistence/invoice-jsonb.transformers';
import { InvoiceBreakdown } from 'modules/invoice/domain/value-objects/invoice-breakdown.vo';
import { BillingUnit } from 'modules/rate-policy/domain/enums/billing-unit.enum';
import { RateKind } from 'modules/rate-policy/domain/enums/rate-kind.enum';
import { RateType } from 'modules/rate-policy/domain/enums/rate-type.enum';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

describe('breakdownTransformer meter snapshot', () => {
  it('round-trips readings and evidence through snake_case jsonb', () => {
    const photo = generateUuid();
    const breakdown = InvoiceBreakdown.create([
      {
        type: RateType.ELECTRICITY,
        name: 'Điện',
        rateKind: RateKind.FLAT,
        unitPrice: '100',
        quantity: '180',
        unit: BillingUnit.KWH,
        serviceStart: '2026-11-01',
        serviceEnd: '2026-11-30',
        prorateRatio: '1.000000',
        amount: '18000',
        previousReading: '1200',
        currentReading: '1380',
        evidenceMediaIds: [photo],
      },
    ]);

    const stored = breakdownTransformer.to(breakdown) as Record<
      string,
      unknown
    >[];
    expect(stored[0]).toMatchObject({
      previous_reading: '1200',
      current_reading: '1380',
      evidence_media_ids: [photo],
    });
    expect(
      (breakdownTransformer.from(stored) as InvoiceBreakdown).value[0],
    ).toMatchObject({
      previousReading: '1200',
      currentReading: '1380',
      evidenceMediaIds: [photo],
    });
  });
});
