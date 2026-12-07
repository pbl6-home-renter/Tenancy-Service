import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceCancelPhase } from '../../domain/enums/invoice-cancel-phase.enum';

@Entity('invoice_cancel_operations')
@Index('IDX_invoice_cancel_operations_phase_updated_at', ['phase', 'updatedAt'])
export class InvoiceCancelOperationTypeormEntity {
  @PrimaryColumn({ type: 'uuid' })
  requestId: Uuid;

  @Column({ type: 'uuid' })
  invoiceId: Uuid;

  @Column({ type: 'uuid' })
  actorId: Uuid;

  @Column({ type: 'varchar', length: 500 })
  reason: string;

  @Column({ type: 'enum', enum: InvoiceCancelPhase })
  phase: InvoiceCancelPhase;

  @Column({ type: 'integer', default: 0 })
  unresolvedReservations: number;

  @Column({ type: 'varchar', length: 64, nullable: true })
  failureCode: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
