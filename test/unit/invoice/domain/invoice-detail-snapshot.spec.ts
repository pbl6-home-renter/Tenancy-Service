import { InvoiceCalculatorService } from 'modules/invoice/domain/services/invoice-calculator.service';
import { InvoiceBreakdown } from 'modules/invoice/domain/value-objects/invoice-breakdown.vo';
import { BillingUnit } from 'modules/rate-policy/domain/enums/billing-unit.enum';
import { RateKind } from 'modules/rate-policy/domain/enums/rate-kind.enum';
import { RateType } from 'modules/rate-policy/domain/enums/rate-type.enum';
import { RateItem } from 'modules/rate-policy/domain/value-objects/rate-item.vo';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

const photo = generateUuid();

function rate(type: RateType, rateKind: RateKind, unit: BillingUnit) {
  return RateItem.create({
    type,
    name: type,
    rateKind,
    unitPrice: '100',
    steps: null,
    billingUnit: unit,
  });
}

function calculate(waterKind: RateKind) {
  return new InvoiceCalculatorService().calculate({
    period: '2026-11',
    contract: {
      startDate: '2026-11-16',
      endDate: null,
      rentPrice: '3000000',
      vehicleCount: 0,
    },
    room: { area: null },
    headCount: 2,
    roomPolicy: {
      isActive: true,
      rates: [
        rate(RateType.ELECTRICITY, RateKind.FLAT, BillingUnit.KWH),
        rate(
          RateType.WATER,
          waterKind,
          waterKind === RateKind.PER_HEAD ? BillingUnit.PERSON : BillingUnit.M3,
        ),
      ],
    },
    readings: {
      electricity: {
        previousReading: '1200',
        currentReading: '1380',
        consumption: '180',
        evidenceMediaIds: [photo],
      },
      water: null,
    },
  });
}

describe('P13-14 invoice detail snapshot', () => {
  it('stores rent unit price, rent ratio and meter readings at generation', () => {
    expect(calculate(RateKind.PER_HEAD)).toMatchObject({
      rentUnitPrice: '3000000.0000',
      rentProrateRatio: '0.500000',
      rentAmount: '1500000.0000',
      breakdown: [
        {
          type: RateType.ELECTRICITY,
          quantity: '180',
          previousReading: '1200',
          currentReading: '1380',
          evidenceMediaIds: [photo],
        },
        {
          type: RateType.WATER,
          previousReading: null,
          currentReading: null,
          evidenceMediaIds: [],
        },
      ],
    });
  });

  it('defaults the meter snapshot for breakdown lines stored before P13-14', () => {
    const [line] = InvoiceBreakdown.create([
      {
        type: RateType.ELECTRICITY,
        name: 'Điện',
        rateKind: RateKind.FLAT,
        unitPrice: '100',
        quantity: '10',
        unit: BillingUnit.KWH,
        serviceStart: '2026-10-01',
        serviceEnd: '2026-10-31',
        prorateRatio: '1.000000',
        amount: '1000',
      },
    ]).value;

    expect(line).toMatchObject({
      previousReading: null,
      currentReading: null,
      evidenceMediaIds: [],
    });
  });

  it('rejects malformed meter snapshot values', () => {
    expect(() =>
      InvoiceBreakdown.create([
        {
          type: RateType.ELECTRICITY,
          name: 'Điện',
          rateKind: RateKind.FLAT,
          unitPrice: '100',
          quantity: '10',
          unit: BillingUnit.KWH,
          serviceStart: '2026-10-01',
          serviceEnd: '2026-10-31',
          prorateRatio: '1.000000',
          amount: '1000',
          evidenceMediaIds: ['not-a-uuid'],
        },
      ]),
    ).toThrow();
  });
});
