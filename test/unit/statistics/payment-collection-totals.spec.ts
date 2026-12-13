import { PaymentCollectionTotalsService } from 'modules/statistics/infrastructure/services/payment-collection-totals.service';
import { IInternalHttpClient } from 'shared/application/ports/internal-http-client.port';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

describe('P15 Payment batch adapter', () => {
  function setup() {
    const get = jest.fn(
      async (
        _peer: unknown,
        _path: string,
        options: { query: { invoiceIds: string } },
      ) => ({
        items: options.query.invoiceIds.split(',').map((invoiceId) => ({
          invoiceId,
          collectedAmount: '0',
          refundedAmount: '0',
        })),
      }),
    );
    return {
      get,
      service: new PaymentCollectionTotalsService({
        get,
      } as unknown as IInternalHttpClient),
    };
  }
  it('deduplicates IDs, splits batches at 100, and avoids a peer call for no invoices', async () => {
    const { get, service } = setup();
    expect(await service.getTotals([])).toEqual([]);
    expect(get).not.toHaveBeenCalled();
    const ids = Array.from({ length: 250 }, () => generateUuid());
    expect(await service.getTotals([...ids, ids[0]])).toHaveLength(250);
    expect(
      get.mock.calls.map((call) => call[2].query.invoiceIds.split(',').length),
    ).toEqual([100, 100, 50]);
    expect(
      get.mock.calls.every(
        (call) => call[1] === '/internal/payments/invoice-collections',
      ),
    ).toBe(true);
  });
  it('drops all collection data if any batch fails, including a timeout', async () => {
    const { get, service } = setup();
    get.mockRejectedValueOnce(new Error('timeout'));
    expect(
      await service.getTotals(
        Array.from({ length: 101 }, () => generateUuid()),
      ),
    ).toBeNull();
  });
  it.each([
    'missing',
    'duplicate',
    'unexpected',
    'number',
    'negative',
    'excess-refund',
    'empty-response',
  ])('rejects %s peer data instead of substituting zero', async (kind) => {
    const { get, service } = setup();
    const ids = [generateUuid(), generateUuid()];
    const items: Record<string, unknown>[] = ids.map((invoiceId) => ({
      invoiceId,
      collectedAmount: '1',
      refundedAmount: '0',
    }));
    if (kind === 'missing') items.pop();
    if (kind === 'duplicate') items[1].invoiceId = ids[0];
    if (kind === 'unexpected') items[1].invoiceId = generateUuid();
    if (kind === 'number') items[0].collectedAmount = 1;
    if (kind === 'negative') items[0].collectedAmount = '-1';
    if (kind === 'excess-refund') items[0].refundedAmount = '2';
    get.mockResolvedValueOnce(
      (kind === 'empty-response' ? {} : { items }) as never,
    );
    expect(await service.getTotals(ids)).toBeNull();
  });
});
