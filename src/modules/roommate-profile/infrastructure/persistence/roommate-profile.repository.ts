import { RoommateSearchFilter } from '../../application/ports/roommate-profile-read.port';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, SelectQueryBuilder } from 'typeorm';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { withTransaction } from 'shared/infrastructure/database/transaction/typeorm-transaction-context';
import { RoommateProfileDetails } from '../../domain/value-objects/roommate-profile-details.vo';
import { RoommateProfileRepository } from '../../domain/repositories/roommate-profile.repository';
import { RoommateProfileReadPort } from '../../application/ports/roommate-profile-read.port';
import { RoommateCandidate } from '../../application/ports/roommate-candidate';
import { RoommateProfileEntity } from './roommate-profile.entity';

// Lead tenant counts once; linked current members are distinct by tenant ID.
// Unlinked current members count by their own record ID.
export const DISCOVERABLE = `p.is_visible = true AND p.is_deleted = false
  AND EXISTS (
    SELECT 1 FROM tenant_user_projections tu
    WHERE tu.user_id = p.tenant_id AND tu.is_deleted = false
  )
  AND (
    NOT EXISTS (
      SELECT 1 FROM contracts c
      WHERE c.is_deleted = false AND c.status = 'active'
        AND (c.tenant_id = p.tenant_id OR EXISTS (
          SELECT 1 FROM contract_members cm WHERE cm.contract_id = c.id
            AND cm.is_deleted = false AND cm.tenant_id = p.tenant_id
            AND cm.joined_at <= CURRENT_DATE
            AND (cm.left_at IS NULL OR cm.left_at > CURRENT_DATE)
        ))
    )
    OR EXISTS (
      SELECT 1 FROM contracts c
      JOIN rooms r ON r.id = c.room_id AND r.is_deleted = false
      WHERE c.is_deleted = false AND c.status = 'active'
        AND (c.tenant_id = p.tenant_id OR EXISTS (
          SELECT 1 FROM contract_members cm WHERE cm.contract_id = c.id
            AND cm.is_deleted = false AND cm.tenant_id = p.tenant_id
            AND cm.joined_at <= CURRENT_DATE
            AND (cm.left_at IS NULL OR cm.left_at > CURRENT_DATE)
        ))
        AND (r.max_occupancy IS NULL OR 1 + (
          SELECT COUNT(DISTINCT COALESCE(cm.tenant_id, cm.id)) FROM contract_members cm
          WHERE cm.contract_id = c.id AND cm.is_deleted = false
            AND cm.joined_at <= CURRENT_DATE
            AND (cm.left_at IS NULL OR cm.left_at > CURRENT_DATE)
            AND (c.tenant_id IS NULL OR cm.tenant_id IS DISTINCT FROM c.tenant_id)
        ) < r.max_occupancy)
    )
  )`;

@Injectable()
export class TypeOrmRoommateProfileRepository
  implements RoommateProfileRepository, RoommateProfileReadPort
{
  constructor(
    @InjectRepository(RoommateProfileEntity)
    private readonly profiles: Repository<RoommateProfileEntity>,
  ) {}

  async save(
    tenantId: string,
    details: RoommateProfileDetails,
  ): Promise<RoommateProfileEntity> {
    await this.profiles.upsert(
      { tenantId, ...details.value, isDeleted: false },
      { conflictPaths: ['tenantId'] },
    );
    return this.profiles.findOneByOrFail({ tenantId });
  }

  findOwn(tenantId: string): Promise<RoommateProfileEntity | null> {
    return this.profiles.findOneBy({ tenantId, isDeleted: false });
  }

  findDiscoverable(id: string): Promise<RoommateProfileEntity | null> {
    return this.profiles
      .createQueryBuilder('p')
      .where('p.id = :id', { id })
      .andWhere(DISCOVERABLE)
      .getOne();
  }

  findDiscoverableByTenantId(
    id: string,
    context: TransactionContext,
  ): Promise<RoommateProfileEntity | null> {
    return withTransaction(this.profiles, context)
      .createQueryBuilder('p')
      .where('p.tenant_id = :id', { id })
      .andWhere(DISCOVERABLE)
      .setLock('pessimistic_write')
      .getOne();
  }

  async findCandidates(
    viewerId: string,
    preferredArea?: string,
    filter?: RoommateSearchFilter,
  ): Promise<RoommateCandidate[]> {
    const query = this.candidateQuery(viewerId, preferredArea);
    if (filter?.gender)
      query.andWhere('p.gender = :gender', { gender: filter.gender });
    if (filter?.budgetMin !== undefined)
      query.andWhere('p.budgetMax >= :budgetMin', {
        budgetMin: filter.budgetMin,
      });
    if (filter?.budgetMax !== undefined)
      query.andWhere('p.budgetMin <= :budgetMax', {
        budgetMax: filter.budgetMax,
      });
    if (filter?.lifestyle === 'noSmoking')
      query.andWhere("p.lifestyle ->> 'smoking' = 'false'");
    if (filter?.lifestyle === 'petFriendly')
      query.andWhere("p.lifestyle ->> 'petFriendly' = 'true'");
    return query
      .select('p.id', 'id')
      .addSelect('p.tenantId', 'tenantId')
      .orderBy('p.createdAt', 'DESC')
      .addOrderBy('p.id', 'ASC')
      .getRawMany<RoommateCandidate>();
  }

  findByIds(ids: string[]): Promise<RoommateProfileEntity[]> {
    return this.profiles.findBy({ id: In(ids), isDeleted: false });
  }

  private candidateQuery(
    viewerId: string,
    preferredArea?: string,
  ): SelectQueryBuilder<RoommateProfileEntity> {
    const query = this.profiles
      .createQueryBuilder('p')
      .where(DISCOVERABLE)
      .andWhere('p.tenant_id != :viewerId', { viewerId });
    if (preferredArea) {
      query.andWhere("p.preferred_area ILIKE :area ESCAPE '\\'", {
        area: `%${preferredArea.replace(/[\\%_]/g, '\\$&')}%`,
      });
    }
    return query;
  }
}
