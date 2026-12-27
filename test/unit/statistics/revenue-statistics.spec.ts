import { RevenuePeriodRange } from 'modules/statistics/domain/value-objects/revenue-period-range.vo';
import { RevenueCollectionCalculator } from 'modules/statistics/domain/services/revenue-collection.calculator';
import { RevenueStatisticsGetQuery } from 'modules/statistics/application/queries/revenue-statistics-get/revenue-statistics-get.query';
import { RevenueStatisticsGetQueryHandler } from 'modules/statistics/application/queries/revenue-statistics-get/revenue-statistics-get.query.handler';
import {
  RevenueInvoice,
  RevenueInvoiceReadPort,
} from 'modules/statistics/application/ports/revenue-invoice-read.port';
import {
  PaymentCollectionTotals,
  PaymentCollectionTotalsPort,
} from 'modules/statistics/application/ports/payment-collection-totals.port';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

function setup() {
  const landlordId = generateUuid(),
    buildingId = generateUuid();
  const invoices: RevenueInvoice[] = ['3000000', '2500000', '2000000'].map(
    (totalAmount, index) => ({
      invoiceId: generateUuid(),
      invoiceCode: `INV-202611-ABC${index}`,
      period: '2026-11',
      totalAmount,
      rentAmount: '2000000.1250',
      issuedAt: new Date('2026-11-01T00:00:00.000Z'),
      dueDate: null,
      tenantName: 'Nguyen Van A',
      tenantPhone: null,
      buildingId,
      buildingName: 'B1',
      roomId: generateUuid(),
      roomName: `P10${index}`,
    }),
  );
  const totals: PaymentCollectionTotals[] = invoices.map((invoice, index) => ({
    invoiceId: invoice.invoiceId,
    collectedAmount: ['3000000', '1000000', '2300000'][index],
    refundedAmount: ['0', '0', '300000'][index],
  }));
  const reader: RevenueInvoiceReadPort = {
    ownsBuilding: jest.fn(async () => true),
    findIssued: jest.fn(async () => invoices),
  };
  const collections: PaymentCollectionTotalsPort = {
    getTotals: jest.fn(async () => totals),
  };
  const handler = new RevenueStatisticsGetQueryHandler(reader, collections);
  const query = new RevenueStatisticsGetQuery(
    landlordId,
    RevenuePeriodRange.create('2026-10', '2026-12', '2026-11'),
    buildingId,
    1,
    20,
  );
  return {
    landlordId,
    buildingId,
    invoices,
    totals,
    reader,
    collections,
    handler,
    query,
  };
}

describe('P15 revenue aggregation', () => {
  it('returns available zero periods and an empty debt page when there are no issued invoices', async () => {
    const state = setup();
    state.invoices.length = 0;
    state.totals.length = 0;
    const result = await state.handler.execute(state.query);
    expect(result.collectionUnavailable).toBe(false);
    expect(result.periods).toHaveLength(3);
    expect(
      result.periods.every(
        (period) =>
          period.invoiceCount === 0 && period.netCollectedAmount === '0',
      ),
    ).toBe(true);
    expect(result.debts?.items).toEqual([]);
    expect(result.debts?.pagination.totalItems).toBe(0);
    expect(result.debts?.pagination.totalPages).toBe(0);
  });
  it('matches the agreed 7.5M issued / 6M after refunds / 1.5M debt example and zero-fills periods', async () => {
    const state = setup();
    const result = await state.handler.execute(state.query);
    expect(result.collectionUnavailable).toBe(false);
    expect(result.periods[1]).toEqual({
      period: '2026-11',
      issuedTotal: '7500000',
      rentIssuedTotal: '6000000.375',
      serviceIssuedTotal: '1499999.625',
      invoiceCount: 3,
      collectedAmount: '6300000',
      refundedAmount: '300000',
      netCollectedAmount: '6000000',
      outstandingAmount: '1500000',
      excessAmount: '0',
      unpaidCount: 0,
      partialCount: 1,
      paidCount: 2,
      overpaidCount: 0,
    });
    expect(result.periods[0]).toMatchObject({
      period: '2026-10',
      invoiceCount: 0,
      issuedTotal: '0',
      netCollectedAmount: '0',
      outstandingAmount: '0',
    });
    expect(result.periods[2]).toMatchObject({
      period: '2026-12',
      issuedTotal: '0',
    });
    const { rentAmount: _rentAmount, issuedAt, ...debt } = state.invoices[1];
    expect(result.debts?.items).toEqual([
      {
        ...debt,
        issuedAt: issuedAt?.toISOString(),
        isOverdue: false,
        collectedAmount: '1000000',
        outstandingAmount: '1500000',
      },
    ]);
    expect(state.reader.findIssued).toHaveBeenCalledWith(
      state.landlordId,
      '2026-10',
      '2026-12',
      state.buildingId,
    );
  });

  it('never offsets debt with another invoice excess; counts excess as a subset of paid', async () => {
    const state = setup();
    state.totals[2].refundedAmount = '0';
    const result = await state.handler.execute(state.query);
    expect(result.periods[1]).toMatchObject({
      netCollectedAmount: '6300000',
      outstandingAmount: '1500000',
      excessAmount: '300000',
      paidCount: 2,
      overpaidCount: 1,
    });
  });

  it('rejects a foreign or unknown building before fetching invoices or Payment', async () => {
    const state = setup();
    (state.reader.ownsBuilding as jest.Mock).mockResolvedValue(false);
    await expect(state.handler.execute(state.query)).rejects.toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
    });
    expect(state.reader.findIssued).not.toHaveBeenCalled();
    expect(state.collections.getTotals).not.toHaveBeenCalled();
  });

  it('preserves issued totals but nulls every collection metric and debts if Payment is unavailable', async () => {
    const state = setup();
    (state.collections.getTotals as jest.Mock).mockResolvedValue(null);
    const result = await state.handler.execute(state.query);
    expect(result.collectionUnavailable).toBe(true);
    expect(result.debts).toBeNull();
    expect(result.periods[1]).toEqual({
      period: '2026-11',
      issuedTotal: '7500000',
      rentIssuedTotal: '6000000.375',
      serviceIssuedTotal: '1499999.625',
      invoiceCount: 3,
      collectedAmount: null,
      refundedAmount: null,
      netCollectedAmount: null,
      outstandingAmount: null,
      excessAmount: null,
      unpaidCount: null,
      partialCount: null,
      paidCount: null,
      overpaidCount: null,
    });
    expect(result.periods[0].collectedAmount).toBeNull();
  });

  it('sorts debt by amount then UUID and paginates only the selected debt period', async () => {
    const state = setup();
    state.totals.forEach((total) => {
      total.collectedAmount = '0';
      total.refundedAmount = '0';
    });
    state.invoices[0].totalAmount = state.invoices[1].totalAmount = '2500000';
    state.invoices[2].period = '2026-12';
    const query = new RevenueStatisticsGetQuery(
      state.landlordId,
      state.query.range,
      state.buildingId,
      2,
      1,
    );
    const result = await state.handler.execute(query);
    const ordered = state.invoices
      .slice(0, 2)
      .sort((a, b) => a.invoiceId.localeCompare(b.invoiceId));
    expect(result.debts?.items.map((item) => item.invoiceId)).toEqual([
      ordered[1].invoiceId,
    ]);
    expect(result.debts?.pagination).toEqual({
      type: 'offset',
      pageNo: 2,
      pageSize: 1,
      totalItems: 2,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true,
    });
    expect(result.periods[1]).toMatchObject({
      unpaidCount: 2,
      partialCount: 0,
      paidCount: 0,
    });
  });

  it('paginates and sorts debt across all selected periods in range mode', async () => {
    const state = setup();
    state.invoices[0].period = '2026-10';
    state.invoices[0].dueDate = '2026-10-05';
    state.totals[0].collectedAmount = '0';
    const query = new RevenueStatisticsGetQuery(
      state.landlordId,
      state.query.range,
      state.buildingId,
      1,
      1,
      'range',
    );

    jest.useFakeTimers({ now: new Date('2026-10-05T16:59:59Z') });
    try {
      const dueToday = await state.handler.execute(query);
      expect(dueToday.debts?.items).toMatchObject([
        { invoiceId: state.invoices[0].invoiceId, isOverdue: false },
      ]);
      expect(dueToday.debts?.pagination).toMatchObject({
        totalItems: 2,
        hasNextPage: true,
      });

      jest.setSystemTime(new Date('2026-10-05T17:00:00Z'));
      const pastDue = await state.handler.execute(query);
      expect(pastDue.debts?.items[0].isOverdue).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps sums above Number.MAX_SAFE_INTEGER exact as strings', async () => {
    const state = setup();
    state.invoices.forEach((invoice) => {
      invoice.totalAmount = '9007199254740993';
    });
    state.totals.forEach((total) => {
      total.collectedAmount = '9007199254740993';
      total.refundedAmount = '0';
    });
    const result = await state.handler.execute(state.query);
    expect(result.periods[1]).toMatchObject({
      issuedTotal: '27021597764222979',
      collectedAmount: '27021597764222979',
      outstandingAmount: '0',
    });
  });
});

describe('Revenue periods and calculator parity', () => {
  it('defaults six invoice periods using Vietnam month boundaries and handles year transitions', () => {
    const range = RevenuePeriodRange.create(
      undefined,
      undefined,
      undefined,
      new Date('2026-12-31T18:00:00Z'),
    );
    expect(range.periods).toEqual([
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
      '2027-01',
    ]);
    expect(range.debtPeriod).toBe('2027-01');
  });
  it.each([
    ['2026-01', undefined, undefined],
    [undefined, '2026-01', undefined],
    ['2026-13', '2026-12', undefined],
    ['0000-01', '0000-02', undefined],
    ['2026-12', '2026-01', undefined],
    ['2024-01', '2026-01', undefined],
    ['2026-01', '2026-12', '2027-01'],
    ['2026-01', '2026-12', '2025-12'],
  ])('rejects invalid range %s / %s / %s', (from, to, debt) => {
    expect(() => RevenuePeriodRange.create(from, to, debt)).toThrow();
  });
  it('accepts 24 inclusive periods and legacy zero total follows Payment paid-first behavior', () => {
    expect(
      RevenuePeriodRange.create('2025-01', '2026-12').periods,
    ).toHaveLength(24);
    expect(
      RevenueCollectionCalculator.calculate('0', '0', '0').collectionStatus,
    ).toBe('paid');
    expect(
      RevenueCollectionCalculator.calculate('3000000', '3100000', '100000'),
    ).toMatchObject({
      collectedAmount: '3100000',
      netCollectedAmount: '3000000',
      excessAmount: '0',
      collectionStatus: 'paid',
    });
  });
});
