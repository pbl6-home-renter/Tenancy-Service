import { BuildingRepository } from 'modules/building/domain/repositories/building.repository';
import { ContractExtendCommand } from 'modules/contract/application/commands/contract-extend/contract-extend.command';
import { ContractExtendCommandHandler } from 'modules/contract/application/commands/contract-extend/contract-extend.command.handler';
import { MediaLookupPort } from 'modules/contract/application/ports/media-lookup.port';
import { ContractMemberNotificationSnapshotService } from 'modules/contract/application/services/contract-member-notification-snapshot.service';
import { ContractNotificationCodeConstant } from 'modules/contract/domain/constants/contract-notification-code.constant';
import { ContractEntity } from 'modules/contract/domain/entities/contract.entity';
import { ContractStatus } from 'modules/contract/domain/enums/contract-status.enum';
import { ContractForbiddenException } from 'modules/contract/domain/exceptions/contract-forbidden.exception';
import { ContractNotActiveException } from 'modules/contract/domain/exceptions/contract-not-active.exception';
import { ContractNotFoundException } from 'modules/contract/domain/exceptions/contract-not-found.exception';
import { SignedFileMissingException } from 'modules/contract/domain/exceptions/signed-file-missing.exception';
import { ContractMemberRepository } from 'modules/contract/domain/repositories/contract-member.repository';
import { ContractRepository } from 'modules/contract/domain/repositories/contract.repository';
import { OutboxRepository } from 'modules/outbox/domain/repositories/outbox.repository';
import { Room } from 'modules/room/domain/entities/room.entity';
import { RoomRepository } from 'modules/room/domain/repositories/room.repository';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';
import {
  createContract,
  createLinkDependencies,
  createMember,
} from '../support/contract-link.fixture';

function setup(options?: {
  status?: ContractStatus;
  tenantId?: Uuid | null;
  signedContractMediaIds?: Uuid[];
}) {
  const deps = createLinkDependencies();
  const tenantId =
    options?.tenantId === undefined ? generateUuid() : options.tenantId;
  const contract = createContract(tenantId, generateUuid(), {
    status: options?.status ?? ContractStatus.ACTIVE,
    signedContractMediaIds: options?.signedContractMediaIds ?? [generateUuid()],
  });
  const memberId = generateUuid();
  const activeMembers = [
    createMember(contract.id, tenantId),
    createMember(contract.id, memberId),
    createMember(contract.id),
    createMember(contract.id, contract.landlordId),
  ];
  const contracts = {
    findByIdForUpdate: jest.fn<Promise<ContractEntity | null>, unknown[]>(
      async () => contract,
    ),
    save: jest.fn(async () => undefined),
  };
  const members = {
    findActiveByContract: jest.fn(async () => activeMembers),
  };
  const mediaLookup: MediaLookupPort = {
    findMedia: jest.fn(async () => null),
    findMediaByIds: jest.fn(async (ids: Uuid[]) =>
      ids.map((id) => ({
        id,
        ownerType: 'contract',
        ownerId: contract.id,
        purpose: 'contract_signed',
        status: 'uploaded',
      })),
    ),
  };
  const room = Room.create({
    landlordId: contract.landlordId,
    buildingId: generateUuid(),
    name: 'Room 101',
    rentPrice: 3_000_000,
    depositAmount: 0,
  });
  const rooms = {
    findById: jest.fn(async () => room),
  };
  const buildings = {
    findById: jest.fn(async () => ({ name: 'Building A' })),
  };
  const snapshots = new ContractMemberNotificationSnapshotService(
    rooms as unknown as RoomRepository,
    buildings as unknown as BuildingRepository,
  );
  const handler = new ContractExtendCommandHandler(
    contracts as unknown as ContractRepository,
    members as unknown as ContractMemberRepository,
    mediaLookup,
    deps.unitOfWork,
    deps.outbox as unknown as OutboxRepository,
    snapshots,
  );
  return {
    ...deps,
    contract,
    memberId,
    contracts,
    members,
    mediaLookup,
    handler,
  };
}

describe('ContractExtendCommandHandler', () => {
  it('extends an active contract, appends addendum media, and emits extended + notification events', async () => {
    const originalMediaId = generateUuid();
    const addendumMediaId = generateUuid();
    const s = setup({ signedContractMediaIds: [originalMediaId] });

    const updated = await s.handler.execute(
      new ContractExtendCommand(
        s.contract.id,
        s.contract.landlordId,
        '2027-06-30',
        'Gia hạn thêm 6 tháng',
        [addendumMediaId],
      ),
    );

    expect(updated.endDate).toBe('2027-06-30');
    expect(updated.description).toBe('Gia hạn thêm 6 tháng');
    expect(updated.signedContractMediaIds).toEqual([
      originalMediaId,
      addendumMediaId,
    ]);
    expect(s.contracts.save).toHaveBeenCalledWith(s.contract, s.context);

    const [messages, context] = s.outbox.append.mock.calls[0];
    expect(context).toBe(s.context);
    expect(messages.map((event) => event.eventType)).toEqual([
      'contract.extended',
      'notification.requested',
    ]);
    expect(messages[0].payload).toMatchObject({
      id: s.contract.id,
      previousEndDate: '2026-12-31',
      endDate: '2027-06-30',
      status: 'active',
    });
    expect(messages[1].payload).toMatchObject({
      sourceService: 'tenancy',
      recipientUserIds: [s.contract.tenantId, s.memberId],
      notification: {
        type: 'system',
        title: ContractNotificationCodeConstant.CONTRACT_EXTENDED_TITLE,
        body: ContractNotificationCodeConstant.CONTRACT_EXTENDED_BODY,
        data: {
          messageKey: 'contract.extended',
          previousEndDate: '2026-12-31',
          endDate: '2027-06-30',
        },
      },
    });
  });

  it('rejects extending when newEndDate is not strictly after current endDate', async () => {
    const s = setup();

    await expect(
      s.handler.execute(
        new ContractExtendCommand(
          s.contract.id,
          s.contract.landlordId,
          '2026-12-31',
        ),
      ),
    ).rejects.toBeInstanceOf(ValidationException);
    expect(s.contracts.save).not.toHaveBeenCalled();
    expect(s.outbox.append).not.toHaveBeenCalled();
  });

  it('rejects extending a non-active contract', async () => {
    const s = setup({ status: ContractStatus.DRAFT });

    await expect(
      s.handler.execute(
        new ContractExtendCommand(
          s.contract.id,
          s.contract.landlordId,
          '2027-06-30',
        ),
      ),
    ).rejects.toBeInstanceOf(ContractNotActiveException);
    expect(s.contracts.save).not.toHaveBeenCalled();
  });

  it('rejects missing or invalid addendum media before opening a transaction', async () => {
    const s = setup();
    (s.mediaLookup.findMediaByIds as jest.Mock).mockResolvedValue([]);

    await expect(
      s.handler.execute(
        new ContractExtendCommand(
          s.contract.id,
          s.contract.landlordId,
          '2027-06-30',
          undefined,
          [generateUuid()],
        ),
      ),
    ).rejects.toBeInstanceOf(SignedFileMissingException);
    expect(s.contracts.findByIdForUpdate).not.toHaveBeenCalled();
  });

  it('returns 403 for a non-owner and 404 for a missing contract', async () => {
    const s = setup();
    await expect(
      s.handler.execute(
        new ContractExtendCommand(s.contract.id, generateUuid(), '2027-06-30'),
      ),
    ).rejects.toBeInstanceOf(ContractForbiddenException);

    s.contracts.findByIdForUpdate.mockResolvedValue(null);
    await expect(
      s.handler.execute(
        new ContractExtendCommand(
          s.contract.id,
          s.contract.landlordId,
          '2027-06-30',
        ),
      ),
    ).rejects.toBeInstanceOf(ContractNotFoundException);
  });
});
