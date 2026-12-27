import { InvoiceBlockReason } from 'modules/invoice/domain/enums/invoice-block-reason.enum';
import { InvoiceCalculatorInput } from 'modules/invoice/domain/services/invoice-calculator.types';
import { InvoiceCalculatorService } from 'modules/invoice/domain/services/invoice-calculator.service';
import { BillingUnit } from 'modules/rate-policy/domain/enums/billing-unit.enum';
import { RateKind } from 'modules/rate-policy/domain/enums/rate-kind.enum';
import { RateType } from 'modules/rate-policy/domain/enums/rate-type.enum';
import { RateItem } from 'modules/rate-policy/domain/value-objects/rate-item.vo';

function rate(type: RateType, unitPrice: string, billingUnit: BillingUnit) {
  return RateItem.create({
    type,
    name: type,
    rateKind: RateKind.FLAT,
    unitPrice,
    steps: null,
    billingUnit,
  });
}

function reading(consumption: string) {
  return {
    previousReading: '100',
    currentReading: String(100 + Number(consumption)),
    consumption,
    evidenceMediaIds: [],
  };
}

function input() {
  return {
    period: '2026-11',
    contract: {
      startDate: '2026-11-01',
      endDate: null,
      rentPrice: '3000000',
      vehicleCount: 1,
    },
    room: { area: '25' },
    headCount: 2,
    roomPolicy: {
      isActive: true,
      rates: [
        rate(RateType.WATER, '500', BillingUnit.M3),
        rate(RateType.ELECTRICITY, '200', BillingUnit.KWH),
      ],
    },
    readings: {
      electricity: reading('10'),
      water: reading('2'),
    },
  };
}

describe('InvoiceCalculatorService', () => {
  it('orders utility lines consistently and calculates rent and consumption charges', () => {
    const result = new InvoiceCalculatorService().calculate(input());

    expect(result).toMatchObject({
      rentAmount: '3000000.0000',
      breakdown: [
        { type: RateType.ELECTRICITY, quantity: '10', amount: '2000.0000' },
        { type: RateType.WATER, quantity: '2', amount: '1000.0000' },
      ],
    });
  });

  it('returns the missing-reading blocker before rate configuration errors', () => {
    const result = new InvoiceCalculatorService().calculate({
      ...input(),
      roomPolicy: null,
      readings: { electricity: null, water: null },
    });

    expect(result).toEqual({ reasonCode: InvoiceBlockReason.READING_MISSING });
  });

  it('prorates rent over the active service days in the invoice period', () => {
    const result = new InvoiceCalculatorService().calculate({
      ...input(),
      period: '2024-02',
      contract: {
        ...input().contract,
        startDate: '2024-02-15',
      },
    });

    expect(result).toMatchObject({ rentAmount: '1551724.1379' });
  });
});

function perHead(type: RateType, unitPrice = '100000') {
  return RateItem.create({
    type,
    name: type,
    rateKind: RateKind.PER_HEAD,
    unitPrice,
    steps: null,
    billingUnit: BillingUnit.PERSON,
  });
}

function calculation(value: InvoiceCalculatorInput) {
  const result = new InvoiceCalculatorService().calculate(value);
  if ('reasonCode' in result) throw new Error(result.reasonCode);
  return result;
}

describe('P13-12 per-head utilities', () => {
  it.each([
    ['2026-11-01', '200000.0000', '1.000000'],
    ['2026-11-16', '100000.0000', '0.500000'],
  ])(
    'charges water per head from %s without a water reading',
    (startDate, amount, ratio) => {
      const value = input();
      const result = calculation({
        ...value,
        contract: { ...value.contract, startDate },
        roomPolicy: {
          isActive: true,
          rates: [value.roomPolicy.rates[1], perHead(RateType.WATER)],
        },
        readings: { electricity: reading('10') },
      });
      expect(result.breakdown).toMatchObject([
        {
          type: RateType.ELECTRICITY,
          quantity: '10',
          amount: '2000.0000',
          prorateRatio: '1.000000',
        },
        {
          type: RateType.WATER,
          quantity: '2',
          amount,
          prorateRatio: ratio,
          serviceStart: startDate,
          serviceEnd: '2026-11-30',
        },
      ]);
    },
  );

  it('charges room flat-rate water for the period without any water reading', () => {
    const value = input();
    const water = RateItem.create({
      type: RateType.WATER,
      name: 'Water',
      rateKind: RateKind.FIXED_PER_PERIOD,
      unitPrice: '125000',
      steps: null,
      billingUnit: BillingUnit.ROOM,
    });
    const result = calculation({
      ...value,
      contract: { ...value.contract, startDate: '2026-11-16' },
      roomPolicy: { isActive: true, rates: [value.roomPolicy.rates[1], water] },
      readings: { electricity: reading('10') },
    });
    expect(
      result.breakdown.find((line) => line.type === RateType.WATER),
    ).toMatchObject({
      quantity: '1',
      amount: '125000.0000',
      previousReading: null,
      currentReading: null,
    });
  });

  it('still requires the electricity reading when water is per head', () => {
    const value = input();
    expect(
      new InvoiceCalculatorService().calculate({
        ...value,
        roomPolicy: {
          isActive: true,
          rates: [value.roomPolicy.rates[1], perHead(RateType.WATER)],
        },
        readings: {},
      }),
    ).toEqual({ reasonCode: InvoiceBlockReason.READING_MISSING });
  });

  it('prorates both real per-head utility rates without any readings', () => {
    const value = input();
    const result = calculation({
      ...value,
      contract: { ...value.contract, startDate: '2026-11-16' },
      roomPolicy: {
        isActive: true,
        rates: [
          perHead(RateType.ELECTRICITY, '150000'),
          perHead(RateType.WATER),
        ],
      },
      readings: {},
    });
    expect(result).toMatchObject({
      rentAmount: '1500000.0000',
      breakdown: [
        {
          type: RateType.ELECTRICITY,
          quantity: '2',
          amount: '150000.0000',
          prorateRatio: '0.500000',
        },
        {
          type: RateType.WATER,
          quantity: '2',
          amount: '100000.0000',
          prorateRatio: '0.500000',
        },
      ],
    });
  });

  it.each(['electricity', 'water'] as const)(
    'requires missing metered %s and never prorates actual consumption',
    (type) => {
      const value = input();
      value.contract.startDate = '2026-11-16';
      expect(
        new InvoiceCalculatorService().calculate({
          ...value,
          readings: { ...value.readings, [type]: null },
        }),
      ).toEqual({ reasonCode: InvoiceBlockReason.READING_MISSING });
      expect(calculation(value).breakdown).toMatchObject([
        { amount: '2000.0000', quantity: '10', prorateRatio: '1.000000' },
        { amount: '1000.0000', quantity: '2', prorateRatio: '1.000000' },
      ]);
    },
  );

  it('uses an active room policy exclusively, without merging rates from the building', () => {
    const value = input();
    const bothPerHead = {
      isActive: true,
      rates: [perHead(RateType.ELECTRICITY), perHead(RateType.WATER)],
    };
    expect(
      calculation({
        ...value,
        roomPolicy: bothPerHead,
        buildingPolicy: value.roomPolicy,
        readings: {},
      }).breakdown.map((line) => line.amount),
    ).toEqual(['200000.0000', '200000.0000']);
    expect(
      calculation({
        ...value,
        roomPolicy: { ...value.roomPolicy, isActive: false },
        buildingPolicy: bothPerHead,
        readings: {},
      }).breakdown.map((line) => line.quantity),
    ).toEqual(['2', '2']);
    expect(
      new InvoiceCalculatorService().calculate({
        ...value,
        roomPolicy: { isActive: true, rates: [perHead(RateType.WATER)] },
        buildingPolicy: value.roomPolicy,
        readings: { electricity: reading('10') },
      }),
    ).toEqual({ reasonCode: InvoiceBlockReason.RATE_MISSING });
    // Building per-head rates cannot waive readings required by an active room policy.
    expect(
      new InvoiceCalculatorService().calculate({
        ...value,
        buildingPolicy: bothPerHead,
        readings: {},
      }),
    ).toEqual({ reasonCode: InvoiceBlockReason.READING_MISSING });
  });

  it('keeps conservative reading precedence with missing, inactive or incomplete policies', () => {
    const value = input();
    for (const roomPolicy of [
      null,
      { ...value.roomPolicy, isActive: false },
      { isActive: true, rates: [perHead(RateType.WATER)] },
    ]) {
      expect(
        new InvoiceCalculatorService().calculate({
          ...value,
          roomPolicy,
          readings: {},
        }),
      ).toEqual({ reasonCode: InvoiceBlockReason.READING_MISSING });
      expect(
        new InvoiceCalculatorService().calculate({ ...value, roomPolicy }),
      ).toEqual({ reasonCode: InvoiceBlockReason.RATE_MISSING });
    }
  });

  it('reports invalid tier configuration only after required readings are present', () => {
    const value = input();
    const invalidTier = {
      ...value.roomPolicy.rates[1].toProps(),
      rateKind: RateKind.TIERED,
      unitPrice: null,
      steps: null,
    };
    const roomPolicy = {
      isActive: true,
      rates: [invalidTier, perHead(RateType.WATER)],
    };
    expect(
      new InvoiceCalculatorService().calculate({
        ...value,
        roomPolicy,
        readings: {},
      }),
    ).toEqual({ reasonCode: InvoiceBlockReason.READING_MISSING });
    expect(
      new InvoiceCalculatorService().calculate({
        ...value,
        roomPolicy,
        readings: { electricity: reading('10') },
      }),
    ).toEqual({ reasonCode: InvoiceBlockReason.TIER_CONFIG_INVALID });
  });

  it('keeps tiered meter consumption and other per-head fees unchanged mid-period', () => {
    const value = input();
    const tiered = RateItem.create({
      ...value.roomPolicy.rates[1].toProps(),
      rateKind: RateKind.TIERED,
      unitPrice: null,
      steps: [
        { from: 0, to: 5, price: '100' },
        { from: 6, to: null, price: '200' },
      ],
    });
    const result = calculation({
      ...value,
      contract: { ...value.contract, startDate: '2026-11-16' },
      roomPolicy: {
        isActive: true,
        rates: [
          tiered,
          value.roomPolicy.rates[0],
          perHead(RateType.CLEANING, '10000'),
        ],
      },
    });
    expect(result.breakdown).toMatchObject([
      {
        amount: '1500.0000',
        prorateRatio: '1.000000',
        tierDetail: [
          { quantity: '5', amount: '500.0000' },
          { quantity: '5', amount: '1000.0000' },
        ],
      },
      { amount: '1000.0000', prorateRatio: '1.000000' },
      { quantity: '2', amount: '10000.0000', prorateRatio: '0.500000' },
    ]);
  });

  it.each([RateType.ELECTRICITY, RateType.WATER, RateType.CLEANING])(
    'blocks %s per head when headCount is zero',
    (type) => {
      const value = input();
      const rates = value.roomPolicy.rates.filter((rate) => rate.type !== type);
      rates.push(perHead(type));
      expect(
        new InvoiceCalculatorService().calculate({
          ...value,
          headCount: 0,
          roomPolicy: { isActive: true, rates },
        }),
      ).toEqual({ reasonCode: InvoiceBlockReason.HEADCOUNT_ZERO });
    },
  );
});
