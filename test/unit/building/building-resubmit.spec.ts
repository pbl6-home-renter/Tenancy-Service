import { OutboxMessage } from 'modules/outbox/domain/entities/outbox-message.entity';
import { OutboxRepository } from 'modules/outbox/domain/repositories/outbox.repository';
import {
  MediaInfo,
  MediaLookupPort,
} from 'modules/media/application/ports/media-lookup.port';
import { BuildingResubmitCommand } from 'modules/building/application/commands/building-resubmit/building-resubmit.command';
import { BuildingResubmitCommandHandler } from 'modules/building/application/commands/building-resubmit/building-resubmit.command.handler';
import { BuildingNotificationRecipientReader } from 'modules/building/application/ports/building-notification-recipient-reader.port';
import { BuildingEntity } from 'modules/building/domain/entities/building.entity';
import { BuildingStatus } from 'modules/building/domain/enums/building-status.enum';
import { BuildingNotFoundException } from 'modules/building/domain/exceptions/building-not-found.exception';
import { BuildingNotOwnedException } from 'modules/building/domain/exceptions/building-not-owned.exception';
import { BuildingResubmitNoChangesException } from 'modules/building/domain/exceptions/building-resubmit-no-changes.exception';
import { BuildingResubmitNotRejectedException } from 'modules/building/domain/exceptions/building-resubmit-not-rejected.exception';
import { BuildingRepository } from 'modules/building/domain/repositories/building.repository';
import { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';

describe('BuildingResubmitCommandHandler', () => {
  const landlordId = generateUuid();
  const otherLandlordId = generateUuid();
  const adminId = generateUuid();
  const buildingId = generateUuid();

  const makeBuilding = (overrides?: {
    status?: BuildingStatus;
    reviewedAt?: Date | null;
    updatedAt?: Date;
    note?: string | null;
  }): BuildingEntity => {
    const status = overrides?.status ?? BuildingStatus.REJECTED;
    const reviewedAt =
      overrides?.reviewedAt !== undefined
        ? overrides.reviewedAt
        : status === BuildingStatus.REJECTED
          ? new Date('2026-04-01T10:00:00.000Z')
          : null;
    const updatedAt =
      overrides?.updatedAt ?? new Date('2026-04-01T10:00:00.000Z');
    const note =
      overrides?.note !== undefined
        ? overrides.note
        : status === BuildingStatus.REJECTED
          ? 'Missing ownership certificate'
          : null;

    return BuildingEntity.reconstitute({
      id: buildingId,
      landlordId,
      name: 'Nha tro Test',
      province: 'Da Nang',
      ward: 'Hoa Khanh Bac',
      address: '123 Nguyen Luong Bang',
      latitude: 16.0738,
      longitude: 108.1499,
      status,
      reviewedBy: reviewedAt ? adminId : null,
      reviewedAt,
      note,
      createdAt: new Date('2026-04-01T08:00:00.000Z'),
      updatedAt,
      isDeleted: false,
    });
  };

  const makeHandler = (
    building: BuildingEntity | null,
    ownerMedia: MediaInfo[] = [],
  ) => {
    const saved: BuildingEntity[] = [];
    const outboxMessages: OutboxMessage[] = [];

    const buildingRepository = {
      findById: jest.fn(),
      findByIdForUpdate: jest.fn().mockResolvedValue(building),
      save: jest.fn().mockImplementation(async (entity: BuildingEntity) => {
        saved.push(entity);
      }),
    } as unknown as jest.Mocked<BuildingRepository>;

    const unitOfWork: IUnitOfWork = {
      run: async <T>(
        work: (context: TransactionContext) => Promise<T>,
      ): Promise<T> => work({} as TransactionContext),
    };

    const outboxRepository: jest.Mocked<OutboxRepository> = {
      append: jest.fn().mockImplementation(async (msgs: OutboxMessage[]) => {
        outboxMessages.push(...msgs);
      }),
    } as unknown as jest.Mocked<OutboxRepository>;

    const notificationRecipients: jest.Mocked<BuildingNotificationRecipientReader> =
      {
        findForLandlord: jest.fn().mockResolvedValue({
          landlordName: 'Chu tro A',
          adminIds: [adminId],
        }),
      };

    const mediaLookup: jest.Mocked<MediaLookupPort> = {
      findMedia: jest.fn(),
      findMediaByIds: jest.fn(),
      findMediaByOwner: jest.fn().mockResolvedValue(ownerMedia),
    };

    const handler = new BuildingResubmitCommandHandler(
      buildingRepository,
      unitOfWork,
      outboxRepository,
      notificationRecipients,
      mediaLookup,
    );

    return { handler, saved, outboxMessages };
  };

  it('resubmits a rejected building when info was updated after reviewedAt', async () => {
    const building = makeBuilding({
      reviewedAt: new Date('2026-04-01T10:00:00.000Z'),
      updatedAt: new Date('2026-04-01T10:05:00.000Z'),
    });
    const { handler, saved, outboxMessages } = makeHandler(building);

    const result = await handler.execute(
      new BuildingResubmitCommand(landlordId, buildingId),
    );

    expect(result.status).toBe(BuildingStatus.PENDING);
    expect(result.note).toBeNull();
    expect(result.reviewedBy).toBeNull();
    expect(result.reviewedAt).toBeNull();
    expect(saved).toHaveLength(1);
    expect(outboxMessages.map((m) => m.eventType)).toEqual([
      'building.resubmitted',
      'notification.requested',
    ]);
  });

  it('resubmits a rejected building when new ownership_proof was uploaded after reviewedAt', async () => {
    const building = makeBuilding({
      reviewedAt: new Date('2026-04-01T10:00:00.000Z'),
      updatedAt: new Date('2026-04-01T10:00:00.000Z'),
    });
    const newProof: MediaInfo = {
      id: generateUuid(),
      ownerType: 'building',
      ownerId: buildingId,
      purpose: 'ownership_proof',
      status: 'uploaded',
      createdAt: '2026-04-01T10:02:00.000Z',
      updatedAt: '2026-04-01T10:02:00.000Z',
    };
    const { handler, outboxMessages } = makeHandler(building, [newProof]);

    const result = await handler.execute(
      new BuildingResubmitCommand(landlordId, buildingId),
    );

    expect(result.status).toBe(BuildingStatus.PENDING);
    expect(result.note).toBeNull();
    expect(outboxMessages).toHaveLength(2);
  });

  it('rejects resubmit when neither info nor ownership proof changed since reviewedAt', async () => {
    const building = makeBuilding({
      reviewedAt: new Date('2026-04-01T10:00:00.000Z'),
      updatedAt: new Date('2026-04-01T10:00:00.000Z'),
    });
    const oldProof: MediaInfo = {
      id: generateUuid(),
      ownerType: 'building',
      ownerId: buildingId,
      purpose: 'ownership_proof',
      status: 'uploaded',
      createdAt: '2026-04-01T08:00:00.000Z',
      updatedAt: '2026-04-01T08:00:00.000Z',
    };
    const { handler } = makeHandler(building, [oldProof]);

    await expect(
      handler.execute(new BuildingResubmitCommand(landlordId, buildingId)),
    ).rejects.toThrow(BuildingResubmitNoChangesException);
  });

  it('rejects resubmit when building status is not rejected', async () => {
    const building = makeBuilding({ status: BuildingStatus.PENDING });
    const { handler } = makeHandler(building);

    await expect(
      handler.execute(new BuildingResubmitCommand(landlordId, buildingId)),
    ).rejects.toThrow(BuildingResubmitNotRejectedException);
  });

  it('rejects resubmit when building does not belong to landlord', async () => {
    const building = makeBuilding();
    const { handler } = makeHandler(building);

    await expect(
      handler.execute(new BuildingResubmitCommand(otherLandlordId, buildingId)),
    ).rejects.toThrow(BuildingNotOwnedException);
  });

  it('rejects resubmit when building does not exist', async () => {
    const { handler } = makeHandler(null);

    await expect(
      handler.execute(
        new BuildingResubmitCommand(landlordId, generateUuid() as Uuid),
      ),
    ).rejects.toThrow(BuildingNotFoundException);
  });
});
