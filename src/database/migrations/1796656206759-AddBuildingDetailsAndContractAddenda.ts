import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBuildingDetailsAndContractAddenda1796656206759 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE buildings
      ADD COLUMN amenities jsonb,
      ADD COLUMN description text,
      ADD COLUMN total_floors integer,
      ADD CONSTRAINT "CHK_buildings_total_floors" CHECK (total_floors > 0)`);
    await queryRunner.query(
      `ALTER TABLE contracts ADD COLUMN addendum_media_ids uuid[] NOT NULL DEFAULT '{}'`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE contracts DROP COLUMN addendum_media_ids',
    );
    await queryRunner.query(`ALTER TABLE buildings DROP CONSTRAINT "CHK_buildings_total_floors",
      DROP COLUMN total_floors, DROP COLUMN description, DROP COLUMN amenities`);
  }
}
