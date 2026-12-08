import { BaseEntity } from 'shared/domain/base/base.entity';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceCancelPhase } from '../enums/invoice-cancel-phase.enum';
import { IdempotencyKeyReusedException } from '../exceptions/idempotency-key-reused.exception';
import type { InvoiceCancelOperationProps } from './invoice-cancel-operation.props';

type CancelRequest = Pick<
  InvoiceCancelOperationProps,
  'requestId' | 'invoiceId' | 'actorId' | 'reason'
>;

export class InvoiceCancelOperation extends BaseEntity {
  private constructor(
    private readonly props: InvoiceCancelOperationProps,
    createdAt: Date,
    updatedAt: Date,
  ) {
    super(props.requestId, createdAt, updatedAt);
  }

  static create(request: CancelRequest): InvoiceCancelOperation {
    const now = new Date();
    return new InvoiceCancelOperation(
      {
        ...request,
        phase: InvoiceCancelPhase.RESERVING,
        unresolvedReservations: 0,
        failureCode: null,
      },
      now,
      now,
    );
  }

  static reconstitute(
    props: InvoiceCancelOperationProps,
    { createdAt, updatedAt }: Pick<BaseEntity, 'createdAt' | 'updatedAt'>,
  ): InvoiceCancelOperation {
    return new InvoiceCancelOperation({ ...props }, createdAt, updatedAt);
  }

  get requestId(): Uuid {
    return this.id;
  }

  get invoiceId(): Uuid {
    return this.props.invoiceId;
  }

  get actorId(): Uuid {
    return this.props.actorId;
  }

  get reason(): string {
    return this.props.reason;
  }

  get phase(): InvoiceCancelPhase {
    return this.props.phase;
  }

  get isTerminal(): boolean {
    return (
      this.phase === InvoiceCancelPhase.SUCCEEDED ||
      this.phase === InvoiceCancelPhase.FAILED
    );
  }

  get hasUnresolvedReservations(): boolean {
    return this.props.unresolvedReservations > 0;
  }

  get failureCode(): string | null {
    return this.props.failureCode;
  }

  assertMatches(invoiceId: Uuid, actorId: Uuid, reason: string): void {
    if (
      this.invoiceId !== invoiceId ||
      this.actorId !== actorId ||
      this.reason !== reason
    ) {
      throw new IdempotencyKeyReusedException();
    }
  }

  beginReservation(): void {
    if (this.phase === InvoiceCancelPhase.RESERVING) {
      this.props.unresolvedReservations += 1;
    }
  }

  recordDefiniteReservationFailure(denialCode: string | null): boolean {
    if (
      this.phase !== InvoiceCancelPhase.RESERVING ||
      !this.hasUnresolvedReservations
    )
      return false;

    this.props.unresolvedReservations -= 1;
    // An earlier timeout or a concurrent reserve can still result in a Payment hold.
    if (denialCode !== null && !this.hasUnresolvedReservations) {
      this.props.phase = InvoiceCancelPhase.FAILED;
      this.props.failureCode = denialCode;
    }
    return true;
  }

  markVoidCommitted(): boolean {
    if (this.phase !== InvoiceCancelPhase.RESERVING) return false;
    this.props.phase = InvoiceCancelPhase.VOID_COMMITTED;
    return true;
  }

  markReleasePending(): boolean {
    if (this.phase !== InvoiceCancelPhase.RESERVING) return false;
    this.props.phase = InvoiceCancelPhase.RELEASE_PENDING;
    this.props.failureCode = 'DEPENDENCY_UNAVAILABLE';
    return true;
  }

  confirmCompletion(
    expectedPhase:
      InvoiceCancelPhase.VOID_COMMITTED | InvoiceCancelPhase.RELEASE_PENDING,
  ): boolean {
    if (this.phase !== expectedPhase) return false;
    this.props.phase =
      expectedPhase === InvoiceCancelPhase.VOID_COMMITTED
        ? InvoiceCancelPhase.SUCCEEDED
        : InvoiceCancelPhase.FAILED;
    return true;
  }

  toProps(): InvoiceCancelOperationProps {
    return { ...this.props };
  }
}
