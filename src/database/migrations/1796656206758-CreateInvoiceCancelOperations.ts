import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateInvoiceCancelOperations1796656206758 implements MigrationInterface {
  name = 'CreateInvoiceCancelOperations1796656206758';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."invoice_cancel_operations_phase_enum" AS ENUM('reserving', 'void_committed', 'release_pending', 'succeeded', 'failed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "invoice_cancel_operations" ("request_id" uuid NOT NULL, "invoice_id" uuid NOT NULL, "actor_id" uuid NOT NULL, "reason" character varying(500) NOT NULL, "phase" "public"."invoice_cancel_operations_phase_enum" NOT NULL, "unresolved_reservations" integer NOT NULL DEFAULT '0', "failure_code" character varying(64), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_7440522292f8c039c1f1f30a954" PRIMARY KEY ("request_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_invoice_cancel_operations_phase_updated_at" ON "invoice_cancel_operations"  ("phase", "updated_at") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_invoice_cancel_operations_phase_updated_at"`,
    );
    await queryRunner.query(`DROP TABLE "invoice_cancel_operations"`);
    await queryRunner.query(
      `DROP TYPE "public"."invoice_cancel_operations_phase_enum"`,
    );
  }
}
