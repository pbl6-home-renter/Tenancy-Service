import type { SeedPlan } from './perf-seed-specification';
import type { PerfConfig } from './perf-seed-runtime';
import type { DataSource } from 'typeorm';
import { TenantProjectionCreatePerfSeeder } from 'modules/contract/infrastructure/seeds/tenant-projection-create-perf.seeder';
import { BuildingCreatePerfSeeder } from 'modules/building/infrastructure/seeds/building-create-perf.seeder';
import { RoomCreatePerfSeeder } from 'modules/room/infrastructure/seeds/room-create-perf.seeder';
import { ContractCreatePerfSeeder } from 'modules/contract/infrastructure/seeds/contract-create-perf.seeder';
import { ContractMemberCreatePerfSeeder } from 'modules/contract/infrastructure/seeds/contract-member-create-perf.seeder';
import { RoommateProfileCreatePerfSeeder } from 'modules/roommate-profile/infrastructure/seeds/roommate-profile-create-perf.seeder';
import { MeterReadingCreatePerfSeeder } from 'modules/meter-reading/infrastructure/seeds/meter-reading-create-perf.seeder';

export const serviceName: string = 'tenancy';
export const ownedTables = [
  'tenant_user_projections',
  'buildings',
  'rooms',
  'contracts',
  'contract_members',
  'roommate_profiles',
  'meter_readings',
];
export const perfSeeders: { run(source: DataSource): Promise<void> }[] = [
  new TenantProjectionCreatePerfSeeder(),
  new BuildingCreatePerfSeeder(),
  new RoomCreatePerfSeeder(),
  new ContractCreatePerfSeeder(),
  new ContractMemberCreatePerfSeeder(),
  new RoommateProfileCreatePerfSeeder(),
  new MeterReadingCreatePerfSeeder(),
];

export async function passwordPrepare(
  _plan: SeedPlan,
  _config: PerfConfig,
  _source: DataSource,
): Promise<void> {
  // Password material belongs exclusively to Identity.
}
