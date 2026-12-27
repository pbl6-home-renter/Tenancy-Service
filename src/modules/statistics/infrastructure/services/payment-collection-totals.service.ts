import { Inject, Injectable, Logger } from '@nestjs/common';
import { INTERNAL_HTTP_DI_TOKEN } from 'shared/application/di-tokens';
import { PeerService } from 'shared/application/http/peer-service.enum';
import { IInternalHttpClient } from 'shared/application/ports/internal-http-client.port';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import {
  PaymentCollectionTotals,
  PaymentCollectionTotalsPort,
} from '../../application/ports/payment-collection-totals.port';

const PAYMENT_COLLECTIONS_PATH = '/internal/payments/invoice-collections';
const BATCH_SIZE = 100;
const CONCURRENCY = 4;

@Injectable()
export class PaymentCollectionTotalsService implements PaymentCollectionTotalsPort {
  private readonly logger = new Logger(PaymentCollectionTotalsService.name);

  constructor(
    @Inject(INTERNAL_HTTP_DI_TOKEN.CLIENT)
    private readonly http: IInternalHttpClient,
  ) {}

  async getTotals(
    invoiceIds: readonly Uuid[],
    faceValues?: ReadonlyMap<Uuid, string>,
  ): Promise<PaymentCollectionTotals[] | null> {
    const ids = [...new Set(invoiceIds)];
    if (ids.length === 0) return [];
    const batches: Uuid[][] = [];
    for (let start = 0; start < ids.length; start += BATCH_SIZE)
      batches.push(ids.slice(start, start + BATCH_SIZE));
    try {
      const items: PaymentCollectionTotals[] = [];
      for (let start = 0; start < batches.length; start += CONCURRENCY) {
        const results = await Promise.all(
          batches
            .slice(start, start + CONCURRENCY)
            .map((batch) => this.getBatch(batch, faceValues)),
        );
        items.push(...results.flat());
      }
      return items;
    } catch {
      // This is display-only data. Never substitute incomplete batches with healthy-looking zero totals.
      this.logger.warn('Revenue collection data is unavailable or invalid');
      return null;
    }
  }

  private async getBatch(
    ids: Uuid[],
    faceValues?: ReadonlyMap<Uuid, string>,
  ): Promise<PaymentCollectionTotals[]> {
    const response = await this.http.get<{ items: PaymentCollectionTotals[] }>(
      PeerService.PAYMENT,
      PAYMENT_COLLECTIONS_PATH,
      {
        query: {
          invoiceIds: ids.join(','),
          ...(faceValues
            ? {
                invoiceFaceValues: ids
                  .map((id) => faceValues.get(id))
                  .join(','),
              }
            : {}),
        },
      },
    );
    if (
      !response ||
      !Array.isArray(response.items) ||
      response.items.length !== ids.length
    )
      throw new Error('Incomplete collection batch');
    const expected = new Set<string>(ids);
    for (const item of response.items) {
      if (
        !item ||
        !expected.delete(item.invoiceId) ||
        typeof item.collectedAmount !== 'string' ||
        !/^[0-9]+$/.test(item.collectedAmount) ||
        typeof item.refundedAmount !== 'string' ||
        !/^[0-9]+$/.test(item.refundedAmount) ||
        BigInt(item.refundedAmount) > BigInt(item.collectedAmount) ||
        (item.paidAt != null &&
          (typeof item.paidAt !== 'string' ||
            !Number.isFinite(Date.parse(item.paidAt))))
      )
        throw new Error('Invalid collection batch item');
    }
    return response.items;
  }
}
