import { Inject, Injectable } from '@nestjs/common';
import {
  RoommateProfileDetails,
  RoommateProfileDetailsInput,
} from '../domain/value-objects/roommate-profile-details.vo';
import { RoommateBudgetRangeInvalidException } from '../domain/exceptions/roommate-budget-range-invalid.exception';
import { RoommateProfileNotFoundException } from '../domain/exceptions/roommate-profile-not-found.exception';
import { RoommateTenantInactiveException } from '../domain/exceptions/roommate-tenant-inactive.exception';
import { RoommateProfileRecord } from '../domain/roommate-profile.types';
import { ROOMMATE_PROFILE_DI_TOKEN } from '../roommate-profile.di-token';
import { RoommateProfileRepository } from '../domain/repositories/roommate-profile.repository';
import {
  RoommateProfileReadPort,
  RoommateSearchFilter,
} from './ports/roommate-profile-read.port';
import {
  TenantDirectoryPort,
  TenantSummary,
} from './ports/tenant-directory.port';
import {
  MyRoommateProfileResult,
  PublicRoommateProfileResult,
} from './roommate-profile.result';

export interface ProfileSearchOptions extends RoommateSearchFilter {
  pageNo: number;
  pageSize: number;
  preferredArea?: string;
}

@Injectable()
export class RoommateProfileService {
  constructor(
    @Inject(ROOMMATE_PROFILE_DI_TOKEN.REPOSITORY)
    private readonly profiles: RoommateProfileRepository,
    @Inject(ROOMMATE_PROFILE_DI_TOKEN.READ_REPOSITORY)
    private readonly reads: RoommateProfileReadPort,
    @Inject(ROOMMATE_PROFILE_DI_TOKEN.TENANT_DIRECTORY)
    private readonly tenants: TenantDirectoryPort,
  ) {}

  async save(tenantId: string, input: RoommateProfileDetailsInput) {
    await this.requireActiveTenant(tenantId);
    const details = RoommateProfileDetails.create(input);
    return this.ownView(await this.profiles.save(tenantId, details));
  }

  async mine(tenantId: string) {
    await this.requireActiveTenant(tenantId);
    const profile = await this.profiles.findOwn(tenantId);
    if (!profile) throw new RoommateProfileNotFoundException();
    return this.ownView(profile);
  }

  async detail(viewerId: string, profileId: string) {
    await this.requireActiveTenant(viewerId);
    const profile = await this.reads.findDiscoverable(profileId);
    if (!profile) throw new RoommateProfileNotFoundException();
    const user = (await this.tenants.findActive([profile.tenantId])).get(
      profile.tenantId.toLowerCase(),
    );
    if (!user) throw new RoommateProfileNotFoundException();
    return this.publicView(profile, user);
  }

  /**
   * The discoverability rule is costly SQL, so it runs once: candidates come
   * back in search order, inactive tenants are dropped and the page is cut
   * here, then only the page's rows are loaded.
   */
  async search(viewerId: string, options: ProfileSearchOptions) {
    const { pageNo, pageSize, budgetMin, budgetMax } = options;
    if (
      budgetMin !== undefined &&
      budgetMax !== undefined &&
      budgetMin > budgetMax
    ) {
      throw new RoommateBudgetRangeInvalidException();
    }
    const [, candidates] = await Promise.all([
      this.requireActiveTenant(viewerId),
      options.gender ||
      options.budgetMin !== undefined ||
      options.budgetMax !== undefined ||
      options.lifestyle
        ? this.reads.findCandidates(viewerId, options.preferredArea, options)
        : this.reads.findCandidates(viewerId, options.preferredArea),
    ]);
    const users = await this.tenants.findActive(
      candidates.map((candidate) => candidate.tenantId),
    );
    const active = candidates.filter((candidate) =>
      users.has(candidate.tenantId.toLowerCase()),
    );
    const pageIds = active
      .slice((pageNo - 1) * pageSize, pageNo * pageSize)
      .map((candidate) => candidate.id);
    const rows = pageIds.length ? await this.reads.findByIds(pageIds) : [];
    const rowById = new Map(rows.map((row) => [row.id, row]));
    const data = pageIds
      .map((id) => rowById.get(id))
      .filter((row): row is RoommateProfileRecord => row !== undefined)
      .map((row) =>
        this.publicView(row, users.get(row.tenantId.toLowerCase())!),
      );
    const totalPages = Math.ceil(active.length / pageSize);
    return {
      data,
      pagination: {
        type: 'offset' as const,
        pageNo,
        pageSize,
        totalItems: active.length,
        totalPages,
        hasNextPage: pageNo < totalPages,
        hasPreviousPage: pageNo > 1,
      },
    };
  }

  private async requireActiveTenant(id: string): Promise<void> {
    if (!(await this.tenants.findActive([id])).has(id.toLowerCase())) {
      throw new RoommateTenantInactiveException();
    }
  }

  private publicView(
    profile: RoommateProfileRecord,
    user: TenantSummary,
  ): PublicRoommateProfileResult {
    return {
      ...this.ownView(profile),
      isVisible: true,
      tenantName: user.name,
      avatarUrl: user.avatarUrl,
    };
  }

  private ownView(profile: RoommateProfileRecord): MyRoommateProfileResult {
    return {
      id: profile.id,
      tenantId: profile.tenantId,
      isVisible: profile.isVisible,
      bio: profile.bio,
      gender: profile.gender,
      birthYear: profile.birthYear,
      occupation: profile.occupation,
      preferredProvince: profile.preferredProvince,
      preferredDistrict: profile.preferredDistrict,
      preferredArea: profile.preferredArea,
      budgetMin: profile.budgetMin,
      budgetMax: profile.budgetMax,
      moveInOn: profile.moveInOn,
      lifestyle: profile.lifestyle,
    };
  }
}
