import { AggregateRoot } from 'shared/domain/base/aggregate-root';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import {
  generateUuid,
  isValidUuid,
  Uuid,
} from 'shared/domain/value-objects/uuid.vo';
import { ContractStatus } from '../enums/contract-status.enum';
import { MediaReference } from 'modules/media/domain/value-objects/media-reference.vo';
import { ContractCreatedEvent } from '../events/contract-created.event';
import { ContractUpdatedEvent } from '../events/contract-updated.event';
import { ContractActivatedEvent } from '../events/contract-activated.event';
import { ContractExtendedEvent } from '../events/contract-extended.event';
import { ContractTerminatedEvent } from '../events/contract-terminated.event';
import { ContractHandoverConflictException } from '../exceptions/contract-handover-conflict.exception';
import { ContractNotActiveException } from '../exceptions/contract-not-active.exception';
import { ContractNotFoundException } from '../exceptions/contract-not-found.exception';
import { ContractNotDraftException } from '../exceptions/contract-not-draft.exception';
import { ContractNotReadyException } from '../exceptions/contract-not-ready.exception';
import { TenantIdentityInvalidException } from '../exceptions/tenant-identity-invalid.exception';
import { TenantPhone } from '../value-objects/tenant-phone.vo';
import {
  ContractProps,
  CreateContractProps,
  UpdateContractProps,
} from './contract.props';

export class ContractEntity extends AggregateRoot {
  // Retained for legacy terminated contracts awaiting handover; never creates new lock cycles.
  private _lockTerminationCycleId: Uuid | null = null;
  private _handoverCompletedOn: string | null = null;
  private _addendumMediaIds: Uuid[] = [];
  private constructor(
    id: Uuid,
    private readonly _landlordId: Uuid,
    private readonly _roomId: Uuid,
    private _tenantId: Uuid | null,
    private _tenantName: string | null,
    private _tenantPhone: string | null,
    private _depositAmount: number,
    private _rentPrice: number,
    private _startDate: string,
    private _endDate: string,
    private _vehicleCount: number | null,
    private _status: ContractStatus,
    private _description: string | null,
    private _activatedAt: Date | null,
    private _templateKey: string | null,
    private _signedContractMedia: MediaReference[],
    createdAt: Date,
    updatedAt: Date,
    isDeleted: boolean,
  ) {
    super(id, createdAt, updatedAt, isDeleted);
  }

  static create(input: CreateContractProps): ContractEntity {
    const now = new Date();
    const contract = ContractEntity.reconstitute({
      ...input,
      id: generateUuid(),
      status: ContractStatus.DRAFT,
      description: null,
      activatedAt: null,
      templateKey: null,
      signedContractMediaIds: [],
      createdAt: now,
      updatedAt: now,
      isDeleted: false,
    });
    contract.addDomainEvent(
      new ContractCreatedEvent(
        contract.id,
        contract.roomId,
        contract.landlordId,
        contract.tenantId,
      ),
    );
    return contract;
  }

  static reconstitute(props: ContractProps): ContractEntity {
    ContractEntity.assertUuid('id', props.id);
    ContractEntity.validateProperties(props);
    if (!Object.values(ContractStatus).includes(props.status)) {
      throw new ValidationException('Invalid contract status');
    }
    ContractEntity.assertNullableText('description', props.description, 500);
    ContractEntity.assertNullableText(
      'templateKey',
      props.templateKey ?? null,
      100,
    );
    if (props.activatedAt !== null) {
      ContractEntity.assertTimestamp('activatedAt', props.activatedAt);
    }
    ContractEntity.assertTimestamp('createdAt', props.createdAt);
    ContractEntity.assertTimestamp('updatedAt', props.updatedAt);

    const contract = new ContractEntity(
      props.id,
      props.landlordId,
      props.roomId,
      props.tenantId,
      props.tenantName,
      props.tenantPhone,
      props.depositAmount,
      props.rentPrice,
      props.startDate,
      props.endDate,
      props.vehicleCount,
      props.status,
      props.description,
      props.activatedAt === null ? null : new Date(props.activatedAt),
      props.templateKey ?? null,
      (props.signedContractMediaIds ?? []).map(MediaReference.create),
      new Date(props.createdAt),
      new Date(props.updatedAt),
      props.isDeleted,
    );
    contract._lockTerminationCycleId = props.lockTerminationCycleId ?? null;
    contract._handoverCompletedOn = props.handoverCompletedOn ?? null;
    contract._addendumMediaIds = (props.addendumMediaIds ?? []).map(
      (id) => MediaReference.create(id).mediaId,
    );
    return contract;
  }

  get lockTerminationCycleId(): Uuid | null {
    return this._lockTerminationCycleId;
  }
  get handoverCompletedOn(): string | null {
    return this._handoverCompletedOn;
  }
  get handoverRequired(): boolean {
    return (
      this.status === ContractStatus.TERMINATED &&
      this._lockTerminationCycleId !== null &&
      this._handoverCompletedOn === null
    );
  }

  completeLockHandover(completedOn: Date): boolean {
    this.assertNotDeleted();
    if (
      this._lockTerminationCycleId === null ||
      this.status !== ContractStatus.TERMINATED
    )
      throw new ValidationException(
        'Contract does not require legacy handover',
      );
    ContractEntity.assertTimestamp('completedOn', completedOn);
    const date = completedOn.toISOString().slice(0, 10);
    if (this._handoverCompletedOn !== null) {
      if (this._handoverCompletedOn !== date)
        throw new ContractHandoverConflictException();
      return false;
    }
    if (date < this.startDate || date > new Date().toISOString().slice(0, 10))
      throw new ValidationException(
        'completedOn must be between the contract start date and today',
      );
    this._handoverCompletedOn = date;
    this.touch();
    return true;
  }

  linkTenant(userId: Uuid, phone: TenantPhone): boolean {
    ContractEntity.assertUuid('tenantId', userId);
    if (
      this.isDeleted ||
      this._tenantId !== null ||
      this._tenantPhone === null ||
      !TenantPhone.create(this._tenantPhone).equals(phone)
    ) {
      return false;
    }
    this._tenantId = userId;
    this.updatedAt.setTime(Date.now());
    return true;
  }

  get landlordId(): Uuid {
    return this._landlordId;
  }

  get roomId(): Uuid {
    return this._roomId;
  }

  get tenantId(): Uuid | null {
    return this._tenantId;
  }

  get tenantName(): string | null {
    return this._tenantName;
  }

  get tenantPhone(): string | null {
    return this._tenantPhone;
  }

  get depositAmount(): number {
    return this._depositAmount;
  }

  get rentPrice(): number {
    return this._rentPrice;
  }

  get startDate(): string {
    return this._startDate;
  }

  get endDate(): string {
    return this._endDate;
  }

  get vehicleCount(): number | null {
    return this._vehicleCount;
  }

  get status(): ContractStatus {
    return this._status;
  }

  isActiveDuring(start: string, end: string): boolean {
    return (
      this._status === ContractStatus.ACTIVE &&
      this._startDate <= end &&
      this._endDate >= start
    );
  }

  get description(): string | null {
    return this._description;
  }

  get activatedAt(): Date | null {
    return this._activatedAt === null ? null : new Date(this._activatedAt);
  }

  get templateKey(): string | null {
    return this._templateKey;
  }

  applyTemplate(templateKey: string): void {
    this.assertDraft();
    ContractEntity.assertText('templateKey', templateKey, 100);
    this._templateKey = templateKey;
    this.recordUpdate();
  }

  get signedContractMediaIds(): Uuid[] {
    return this._signedContractMedia.map((reference) => reference.mediaId);
  }

  get addendumMediaIds(): Uuid[] {
    return [...this._addendumMediaIds];
  }

  updateDraft(input: UpdateContractProps, tenantId = this.tenantId): void {
    this.assertDraft();
    if (Object.values(input).every((value) => value === undefined)) {
      throw new ValidationException('At least one update field is required');
    }
    const next = {
      landlordId: this.landlordId,
      roomId: this.roomId,
      tenantId,
      tenantName:
        input.tenantName === undefined ? this.tenantName : input.tenantName,
      tenantPhone:
        input.tenantPhone === undefined ? this.tenantPhone : input.tenantPhone,
      rentPrice:
        input.rentPrice === undefined ? this.rentPrice : input.rentPrice,
      depositAmount:
        input.depositAmount === undefined
          ? this.depositAmount
          : input.depositAmount,
      startDate:
        input.startDate === undefined ? this.startDate : input.startDate,
      endDate: input.endDate === undefined ? this.endDate : input.endDate,
      vehicleCount:
        input.vehicleCount === undefined
          ? this.vehicleCount
          : input.vehicleCount,
    };
    const description =
      input.description === undefined ? this.description : input.description;
    ContractEntity.validateProperties(next);
    ContractEntity.assertNullableText('description', description, 500);
    this._tenantId = next.tenantId;
    this._tenantName = next.tenantName;
    this._tenantPhone = next.tenantPhone;
    this._rentPrice = next.rentPrice;
    this._depositAmount = next.depositAmount;
    this._startDate = next.startDate;
    this._endDate = next.endDate;
    this._vehicleCount = next.vehicleCount;
    this._description = description;
    this.recordUpdate();
  }

  updateActive(input: UpdateContractProps): void {
    this.assertNotDeleted();
    if (
      this.status !== ContractStatus.ACTIVE ||
      Object.keys(input).some(
        (field) => field !== 'vehicleCount' && field !== 'description',
      )
    ) {
      throw new ContractNotDraftException(this.id);
    }
    if (input.vehicleCount === undefined && input.description === undefined) {
      throw new ValidationException('At least one update field is required');
    }
    if (
      input.vehicleCount !== undefined &&
      input.vehicleCount !== null &&
      (!Number.isInteger(input.vehicleCount) ||
        input.vehicleCount < 0 ||
        input.vehicleCount > 2_147_483_647)
    ) {
      throw new ValidationException(
        'vehicleCount must be null or a non-negative integer',
      );
    }
    if (input.description !== undefined) {
      ContractEntity.assertNullableText('description', input.description, 500);
    }
    if (input.vehicleCount !== undefined) {
      this._vehicleCount = input.vehicleCount;
    }
    if (input.description !== undefined) {
      this._description = input.description;
    }
    this.recordUpdate();
  }

  terminate(completedOn: Date): void {
    this.assertNotDeleted();
    if (this.status !== ContractStatus.ACTIVE) {
      throw new ContractNotActiveException();
    }
    ContractEntity.assertTimestamp('completedOn', completedOn);
    const checkoutDate = new Date(completedOn);
    checkoutDate.setUTCHours(0, 0, 0, 0);
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    if (
      checkoutDate.getUTCFullYear() < 1 ||
      checkoutDate.getUTCFullYear() > 9999 ||
      checkoutDate.getTime() < new Date(this.startDate).getTime() ||
      checkoutDate.getTime() > today.getTime()
    ) {
      throw new ValidationException(
        'completedOn must be between the contract start date and today',
      );
    }
    this._status = ContractStatus.TERMINATED;
    this.touch();
    this.addDomainEvent(
      new ContractTerminatedEvent(
        this.id,
        this.roomId,
        this.landlordId,
        checkoutDate,
      ),
    );
  }

  /** Extends an active contract's endDate without mutating rent, deposit or original signed files. */
  extend(
    newEndDate: string,
    options?: {
      description?: string | null;
      addendumMediaIds?: Uuid[];
    },
  ): void {
    this.assertNotDeleted();
    if (this._status !== ContractStatus.ACTIVE) {
      throw new ContractNotActiveException();
    }
    ContractEntity.assertDate('newEndDate', newEndDate);
    if (newEndDate <= this._endDate) {
      throw new ValidationException(
        'newEndDate must be after the current endDate',
      );
    }
    if (options?.description !== undefined) {
      ContractEntity.assertNullableText(
        'description',
        options.description,
        500,
      );
    }
    const addendumMediaIds = options?.addendumMediaIds ?? [];
    if (addendumMediaIds.length > 0) {
      if (
        !addendumMediaIds.every(isValidUuid) ||
        new Set(addendumMediaIds).size !== addendumMediaIds.length
      ) {
        throw new ValidationException('addendumMediaIds must be unique UUIDs');
      }
      const existing = new Set(this.signedContractMediaIds);
      if (addendumMediaIds.some((id) => existing.has(id))) {
        throw new ValidationException(
          'addendumMediaIds must not duplicate existing signed media',
        );
      }
    }

    this._addendumMediaIds.push(...addendumMediaIds);
    const previousEndDate = this._endDate;
    this._endDate = newEndDate;
    if (options?.description !== undefined) {
      this._description = options.description;
    }
    if (addendumMediaIds.length > 0) {
      this._signedContractMedia = [
        ...this._signedContractMedia,
        ...addendumMediaIds.map(MediaReference.create),
      ];
    }
    this.touch();
    this.addDomainEvent(
      new ContractExtendedEvent(
        this.id,
        this.roomId,
        this.landlordId,
        previousEndDate,
        newEndDate,
      ),
    );
  }

  /** The application verifies the signed artifact in Media before calling this. */
  activate(
    signedMediaIds: Uuid[],
    now: Date,
    buildingId: Uuid,
    tenantUserIds: Uuid[],
  ): void {
    this.assertNotDeleted();
    if (
      ![ContractStatus.DRAFT, ContractStatus.SIGNED].includes(this.status) ||
      signedMediaIds.length === 0 ||
      !signedMediaIds.every(isValidUuid) ||
      new Set(signedMediaIds).size !== signedMediaIds.length
    ) {
      throw new ContractNotReadyException(this.id);
    }
    ContractEntity.assertTimestamp('activation time', now);
    this._status = ContractStatus.ACTIVE;
    this._activatedAt = new Date(now);
    this._signedContractMedia = signedMediaIds.map(MediaReference.create);
    this.touch();
    this.addDomainEvent(
      new ContractActivatedEvent(
        this.id,
        this.roomId,
        buildingId,
        this.landlordId,
        this.tenantId,
        tenantUserIds,
        now.toISOString(),
      ),
    );
  }

  private assertDraft(): void {
    this.assertNotDeleted();
    if (this.status !== ContractStatus.DRAFT) {
      throw new ContractNotDraftException(this.id);
    }
  }

  private assertNotDeleted(): void {
    if (this.isDeleted) throw new ContractNotFoundException(this.id);
  }

  private touch(): void {
    this.updatedAt.setTime(Date.now());
  }

  private recordUpdate(): void {
    this.touch();
    this.addDomainEvent(new ContractUpdatedEvent(this.id, this.description));
  }

  private static validateProperties(props: CreateContractProps): void {
    this.assertUuid('landlordId', props.landlordId);
    this.assertUuid('roomId', props.roomId);
    if (props.tenantId !== null) this.assertUuid('tenantId', props.tenantId);
    if (
      props.tenantId === null &&
      (typeof props.tenantName !== 'string' ||
        !props.tenantName.trim() ||
        typeof props.tenantPhone !== 'string' ||
        !props.tenantPhone.trim())
    ) {
      throw new TenantIdentityInvalidException();
    }
    this.assertNullableText('tenantName', props.tenantName, 254);
    if (
      props.tenantPhone !== null &&
      (typeof props.tenantPhone !== 'string' ||
        !/^(0[0-9]{9}|\+84[0-9]{9})$/.test(props.tenantPhone))
    ) {
      throw new ValidationException(
        'tenantPhone must be a valid Vietnamese phone number',
      );
    }
    for (const field of ['depositAmount', 'rentPrice'] as const) {
      if (!Number.isFinite(props[field]) || props[field] < 0) {
        throw new ValidationException(
          `${field} must be a non-negative finite number`,
        );
      }
    }
    if (
      props.vehicleCount !== null &&
      (!Number.isInteger(props.vehicleCount) ||
        props.vehicleCount < 0 ||
        props.vehicleCount > 2_147_483_647)
    ) {
      throw new ValidationException(
        'vehicleCount must be null or a non-negative integer',
      );
    }
    this.assertDate('startDate', props.startDate);
    this.assertDate('endDate', props.endDate);
    if (props.startDate >= props.endDate) {
      throw new ValidationException('startDate must be before endDate');
    }
  }

  private static assertUuid(field: string, value: Uuid): void {
    if (!isValidUuid(value))
      throw new ValidationException(`${field} must be a valid UUID`);
  }

  private static assertText(field: string, value: unknown, max: number): void {
    if (typeof value !== 'string' || !value.trim() || [...value].length > max) {
      throw new ValidationException(
        `${field} must contain 1–${max} characters`,
      );
    }
  }

  private static assertNullableText(
    field: string,
    value: string | null,
    max: number,
  ): void {
    if (value !== null) this.assertText(field, value, max);
  }

  private static assertDate(field: string, value: string): void {
    if (
      typeof value !== 'string' ||
      !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
      throw new ValidationException(`${field} must be a valid YYYY-MM-DD date`);
    }
    const date = new Date(`${value}T00:00:00.000Z`);
    if (
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value
    ) {
      throw new ValidationException(`${field} must be a valid YYYY-MM-DD date`);
    }
  }

  private static assertTimestamp(field: string, value: Date): void {
    if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
      throw new ValidationException(`${field} must be a valid date`);
    }
  }
}
