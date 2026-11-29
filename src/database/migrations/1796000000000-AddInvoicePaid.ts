import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddInvoicePaid1796000000000 implements MigrationInterface {
  name = 'AddInvoicePaid1796000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('LOCK TABLE "invoices" IN ACCESS EXCLUSIVE MODE');
    await queryRunner.query('DROP INDEX "UQ_invoices_contract_period"');
    await queryRunner.query(
      'ALTER TABLE "invoices" DROP CONSTRAINT "CHK_invoices_issued_at"',
    );
    await queryRunner.query(
      'ALTER TABLE "invoices" ALTER COLUMN "status" DROP DEFAULT',
    );
    await queryRunner.query(
      'ALTER TYPE "public"."invoice_status_enum" RENAME TO "invoice_status_enum_old"',
    );
    await queryRunner.query(
      `CREATE TYPE "public"."invoice_status_enum" AS ENUM ('pending', 'issued', 'void', 'paid')`,
    );
    await queryRunner.query(
      'ALTER TABLE "invoices" ALTER COLUMN "status" TYPE "public"."invoice_status_enum" USING "status"::text::"public"."invoice_status_enum"',
    );
    await queryRunner.query('DROP TYPE "public"."invoice_status_enum_old"');
    await queryRunner.query(
      `ALTER TABLE "invoices" ALTER COLUMN "status" SET DEFAULT 'pending', ADD COLUMN "paid_at" timestamptz, ADD COLUMN "paid_by" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD CONSTRAINT "CHK_invoices_issued_at" CHECK ((status = 'pending' AND issued_at IS NULL) OR (status IN ('issued', 'paid') AND issued_at IS NOT NULL) OR status = 'void'), ADD CONSTRAINT "CHK_invoices_paid" CHECK ((status = 'paid' AND paid_at IS NOT NULL AND paid_by IS NOT NULL AND paid_at >= issued_at) OR (status <> 'paid' AND paid_at IS NULL AND paid_by IS NULL))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_invoices_contract_period" ON "invoices" ("contract_id", "period") WHERE status IN ('pending', 'issued', 'paid') AND is_deleted = false`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('LOCK TABLE "invoices" IN ACCESS EXCLUSIVE MODE');
    const rows: { exists: boolean }[] = await queryRunner.query(
      `SELECT EXISTS(SELECT 1 FROM "invoices" WHERE status = 'paid' OR paid_at IS NOT NULL OR paid_by IS NOT NULL) AS "exists"`,
    );
    if (rows[0].exists)
      throw new Error(
        'Cannot revert AddInvoicePaid: collection records exist; retain this migration and use a forward-compatible rollback',
      );
    await queryRunner.query('DROP INDEX "UQ_invoices_contract_period"');
    await queryRunner.query(
      'ALTER TABLE "invoices" DROP CONSTRAINT "CHK_invoices_paid", DROP CONSTRAINT "CHK_invoices_issued_at", DROP COLUMN "paid_at", DROP COLUMN "paid_by"',
    );
    await queryRunner.query(
      'ALTER TABLE "invoices" ALTER COLUMN "status" DROP DEFAULT',
    );
    await queryRunner.query(
      'ALTER TYPE "public"."invoice_status_enum" RENAME TO "invoice_status_enum_paid"',
    );
    await queryRunner.query(
      `CREATE TYPE "public"."invoice_status_enum" AS ENUM ('pending', 'issued', 'void')`,
    );
    await queryRunner.query(
      'ALTER TABLE "invoices" ALTER COLUMN "status" TYPE "public"."invoice_status_enum" USING "status"::text::"public"."invoice_status_enum"',
    );
    await queryRunner.query('DROP TYPE "public"."invoice_status_enum_paid"');
    await queryRunner.query(
      `ALTER TABLE "invoices" ALTER COLUMN "status" SET DEFAULT 'pending', ADD CONSTRAINT "CHK_invoices_issued_at" CHECK ((status = 'pending' AND issued_at IS NULL) OR (status = 'issued' AND issued_at IS NOT NULL) OR status = 'void')`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_invoices_contract_period" ON "invoices" ("contract_id", "period") WHERE status IN ('pending', 'issued') AND is_deleted = false`,
    );
  }
}
