import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { invoiceRemainingAmount } from 'modules/invoice/application/invoice-remaining-amount';
import { InvoiceStatus } from 'modules/invoice/domain/enums/invoice-status.enum';
import { MediaLookupPort } from 'modules/media/application/ports/media-lookup.port';
import { roomPhotoUrls } from 'modules/room/application/room-photo-urls';
import {
  PAYMENT_COLLECTION_TOTALS,
  PaymentCollectionTotalsPort,
} from 'modules/statistics/application/ports/payment-collection-totals.port';
import { IssueCountsService } from 'modules/statistics/infrastructure/services/issue-counts.service';
import { INTERNAL_HTTP_DI_TOKEN } from 'shared/application/di-tokens';
import { PeerService } from 'shared/application/http/peer-service.enum';
import { PaginatedResult } from 'shared/application/pagination/paginated-result';
import { IInternalHttpClient } from 'shared/application/ports/internal-http-client.port';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { CONTRACT_DI_TOKEN } from '../../../contract.di-token';
import { RoomHubPageQueryPort } from '../../ports/room-hub-page-query.port';
import { RoomHubListQuery } from './room-hub-list.query';
import { RoomHubListResult } from './room-hub-list.result';

type Landlord = NonNullable<RoomHubListResult['landlord']> & {
  isDeleted: boolean;
};

@QueryHandler(RoomHubListQuery)
export class RoomHubListQueryHandler implements IQueryHandler<
  RoomHubListQuery,
  PaginatedResult<RoomHubListResult>
> {
  constructor(
    @Inject(CONTRACT_DI_TOKEN.ROOM_HUB_PAGE_QUERY)
    private readonly pageQuery: RoomHubPageQueryPort,
    @Inject(CONTRACT_DI_TOKEN.MEDIA_LOOKUP)
    private readonly media: MediaLookupPort,
    @Inject(PAYMENT_COLLECTION_TOTALS)
    private readonly collections: PaymentCollectionTotalsPort,
    @Inject(INTERNAL_HTTP_DI_TOKEN.CLIENT)
    private readonly http: IInternalHttpClient,
    private readonly issues: IssueCountsService,
  ) {}

  async execute(
    query: RoomHubListQuery,
  ): Promise<PaginatedResult<RoomHubListResult>> {
    const page = await this.pageQuery.findPage(query.tenantId, query.options);
    if (page.data.length === 0) return page;

    const faceValues = new Map(
      page.data.flatMap(({ currentInvoice }) =>
        currentInvoice?.invoiceStatus === InvoiceStatus.ISSUED
          ? [[currentInvoice.id, currentInvoice.totalAmount] as const]
          : [],
      ),
    );
    const [media, landlords, totals, issues] = await Promise.all([
      this.media
        .findMediaByIds(page.data.flatMap((room) => room.photoMediaIds))
        .catch(() => []),
      this.findLandlords(page.data.map((room) => room.landlordId)),
      this.collections.getTotals([...faceValues.keys()], faceValues),
      this.issues.get(page.data.map((room) => room.contractId)),
    ]);
    const collected = new Map(totals?.map((total) => [total.invoiceId, total]));
    return {
      ...page,
      data: page.data.map((room) => {
        const contact = landlords.get(room.landlordId);
        const invoice = room.currentInvoice;
        return {
          ...room,
          coverPhotoUrl:
            roomPhotoUrls(
              room.roomId,
              room.photoMediaIds,
              media,
              room.buildingId,
            )[0] ?? null,
          landlord: contact
            ? {
                id: contact.id,
                name: contact.name,
                phone: contact.phone,
                avatarUrl: contact.avatarUrl,
              }
            : null,
          currentInvoice: invoice
            ? {
                ...invoice,
                paidAt:
                  invoice.paidAt ?? collected.get(invoice.id)?.paidAt ?? null,
                remainingAmount: invoiceRemainingAmount(
                  invoice.invoiceStatus,
                  invoice.totalAmount,
                  collected.get(invoice.id)?.collectedAmount,
                ),
              }
            : null,
          activeIssuesCount:
            issues === null ? null : (issues.get(room.contractId)?.active ?? 0),
        };
      }),
    };
  }

  private async findLandlords(ids: Uuid[]): Promise<Map<Uuid, Landlord>> {
    const users = await this.http
      .get<Landlord[]>(PeerService.IDENTITY, '/internal/users', {
        query: { ids: [...new Set(ids)].join(',') },
      })
      .catch(() => []);
    return new Map(
      users.filter((user) => !user.isDeleted).map((user) => [user.id, user]),
    );
  }
}
