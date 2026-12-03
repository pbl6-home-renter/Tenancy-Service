import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddInvoiceRentSnapshot1796286894952 implements MigrationInterface {
  name = 'AddInvoiceRentSnapshot1796286894952';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD "rent_unit_price" numeric(14,4)`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD "rent_prorate_ratio" numeric(7,6)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP COLUMN "rent_prorate_ratio"`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP COLUMN "rent_unit_price"`,
    );
  }
}
