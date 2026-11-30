import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddInvoiceIssuedTenantSnapshot1796051033583 implements MigrationInterface {
  name = 'AddInvoiceIssuedTenantSnapshot1796051033583';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD "issued_tenant_ids" uuid array`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD CONSTRAINT "CHK_invoices_tenant_snapshot_issued" CHECK (issued_tenant_ids IS NULL OR issued_at IS NOT NULL)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP CONSTRAINT "CHK_invoices_tenant_snapshot_issued"`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP COLUMN "issued_tenant_ids"`,
    );
  }
}
