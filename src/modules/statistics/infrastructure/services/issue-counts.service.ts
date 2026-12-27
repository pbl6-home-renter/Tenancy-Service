import { Inject, Injectable, Logger } from '@nestjs/common';
import { INTERNAL_HTTP_DI_TOKEN } from 'shared/application/di-tokens';
import { PeerService } from 'shared/application/http/peer-service.enum';
import { IInternalHttpClient } from 'shared/application/ports/internal-http-client.port';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

interface ContractIssueCounts {
  contractId: Uuid;
  open: number;
  urgent: number;
  active: number;
}

@Injectable()
export class IssueCountsService {
  private readonly logger = new Logger(IssueCountsService.name);

  constructor(
    @Inject(INTERNAL_HTTP_DI_TOKEN.CLIENT)
    private readonly http: IInternalHttpClient,
  ) {}

  async get(
    contractIds: Uuid[],
  ): Promise<Map<Uuid, ContractIssueCounts> | null> {
    const ids = [...new Set(contractIds)];
    const counts = new Map<Uuid, ContractIssueCounts>();
    try {
      for (let start = 0; start < ids.length; start += 100) {
        const items = await this.http.get<ContractIssueCounts[]>(
          PeerService.COMMUNITY,
          '/internal/issues/counts',
          {
            query: { contractIds: ids.slice(start, start + 100).join(',') },
          },
        );
        for (const item of items) counts.set(item.contractId, item);
      }
      return counts;
    } catch {
      this.logger.warn('Issue counts unavailable');
      return null;
    }
  }
}
