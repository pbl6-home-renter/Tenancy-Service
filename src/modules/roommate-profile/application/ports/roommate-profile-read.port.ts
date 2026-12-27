import { RoommateProfileRecord } from '../../domain/roommate-profile.types';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { RoommateCandidate } from './roommate-candidate';

export interface RoommateSearchFilter {
  gender?: string;
  budgetMin?: number;
  budgetMax?: number;
  lifestyle?: 'noSmoking' | 'petFriendly';
}

export interface RoommateProfileReadPort {
  findDiscoverable(id: string): Promise<RoommateProfileRecord | null>;
  findDiscoverableByTenantId(
    id: string,
    context: TransactionContext,
  ): Promise<RoommateProfileRecord | null>;
  /** Evaluates the discoverability rule once for the whole search. */
  findCandidates(
    viewerId: string,
    preferredArea?: string,
    filter?: RoommateSearchFilter,
  ): Promise<RoommateCandidate[]>;
  findByIds(ids: string[]): Promise<RoommateProfileRecord[]>;
}
