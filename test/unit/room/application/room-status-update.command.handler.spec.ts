import { OutboxRepository } from 'modules/outbox/domain/repositories/outbox.repository';
import { RoomStatusUpdateCommand } from 'modules/room/application/commands/room-status-update/room-status-update.command';
import { RoomStatusUpdateCommandHandler } from 'modules/room/application/commands/room-status-update/room-status-update.command.handler';
import { RoomActiveContractCheckerPort } from 'modules/room/application/ports/room-active-contract-checker.port';
import { Room } from 'modules/room/domain/entities/room.entity';
import { RoomStatus } from 'modules/room/domain/enums/room-status.enum';
import { InvalidRoomTransitionException } from 'modules/room/domain/exceptions/invalid-room-transition.exception';
import { RoomHasActiveContractException } from 'modules/room/domain/exceptions/room-has-active-contract.exception';
import { RoomNotFoundException } from 'modules/room/domain/exceptions/room-not-found.exception';
import { RoomNotOwnedException } from 'modules/room/domain/exceptions/room-not-owned.exception';
import { RoomRepository } from 'modules/room/domain/repositories/room.repository';
import { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';

function setup(options: { room: Room | null; hasActive: boolean }) {
  const context: TransactionContext = { kind: 'transaction' };
  const roomRepository = {
    findByIdForUpdate: jest.fn(async () => options.room),
    save: jest.fn(async () => undefined),
  };
  const outboxRepository = { append: jest.fn(async () => undefined) };
  const checker: RoomActiveContractCheckerPort = {
    hasActiveContract: jest.fn(
      async (_id: Uuid, passed?: TransactionContext) => {
        expect(passed).toBe(context);
        return options.hasActive;
      },
    ),
  };
  const unitOfWork = {
    run: jest.fn(async (work: (ctx: TransactionContext) => Promise<unknown>) =>
      work(context),
    ),
  };
  const handler = new RoomStatusUpdateCommandHandler(
    roomRepository as unknown as RoomRepository,
    unitOfWork as unknown as IUnitOfWork,
    outboxRepository as unknown as OutboxRepository,
    checker,
  );
  return { handler, roomRepository, outboxRepository, checker };
}

function createRoom(landlordId: Uuid) {
  const room = Room.create({
    landlordId,
    buildingId: generateUuid(),
    name: 'Room 101',
    rentPrice: 3_000_000,
    depositAmount: 0,
  });
  room.pullDomainEvents();
  return room;
}

describe('RoomStatusUpdateCommandHandler', () => {
  it('transitions an available room to maintenance and appends outbox events', async () => {
    const landlordId = generateUuid();
    const room = createRoom(landlordId);
    const { handler, roomRepository, outboxRepository } = setup({
      room,
      hasActive: false,
    });

    const updated = await handler.execute(
      new RoomStatusUpdateCommand(room.id, landlordId, RoomStatus.MAINTENANCE),
    );

    expect(updated.status).toBe(RoomStatus.MAINTENANCE);
    expect(roomRepository.save).toHaveBeenCalledTimes(1);
    expect(outboxRepository.append).toHaveBeenCalledTimes(1);
  });

  it('transitions a maintenance room back to available and appends outbox events', async () => {
    const landlordId = generateUuid();
    const room = createRoom(landlordId);
    room.markMaintenance();
    room.pullDomainEvents();
    const { handler, roomRepository, outboxRepository } = setup({
      room,
      hasActive: false,
    });

    const updated = await handler.execute(
      new RoomStatusUpdateCommand(room.id, landlordId, RoomStatus.AVAILABLE),
    );

    expect(updated.status).toBe(RoomStatus.AVAILABLE);
    expect(roomRepository.save).toHaveBeenCalledTimes(1);
    expect(outboxRepository.append).toHaveBeenCalledTimes(1);
  });

  it('rejects setting status to occupied', async () => {
    const landlordId = generateUuid();
    const room = createRoom(landlordId);
    const { handler, roomRepository, outboxRepository } = setup({
      room,
      hasActive: false,
    });

    await expect(
      handler.execute(
        new RoomStatusUpdateCommand(room.id, landlordId, RoomStatus.OCCUPIED),
      ),
    ).rejects.toBeInstanceOf(InvalidRoomTransitionException);
    expect(roomRepository.save).not.toHaveBeenCalled();
    expect(outboxRepository.append).not.toHaveBeenCalled();
  });

  it('rejects changing status when the room has an active contract', async () => {
    const landlordId = generateUuid();
    const room = createRoom(landlordId);
    const { handler, roomRepository, outboxRepository } = setup({
      room,
      hasActive: true,
    });

    await expect(
      handler.execute(
        new RoomStatusUpdateCommand(
          room.id,
          landlordId,
          RoomStatus.MAINTENANCE,
        ),
      ),
    ).rejects.toBeInstanceOf(RoomHasActiveContractException);
    expect(roomRepository.save).not.toHaveBeenCalled();
    expect(outboxRepository.append).not.toHaveBeenCalled();
  });

  it('returns 403 for a non-owner before checking contracts', async () => {
    const room = createRoom(generateUuid());
    const { handler, checker } = setup({ room, hasActive: true });

    await expect(
      handler.execute(
        new RoomStatusUpdateCommand(
          room.id,
          generateUuid(),
          RoomStatus.MAINTENANCE,
        ),
      ),
    ).rejects.toBeInstanceOf(RoomNotOwnedException);
    expect(checker.hasActiveContract).not.toHaveBeenCalled();
  });

  it('returns 404 when the room does not exist', async () => {
    const { handler } = setup({ room: null, hasActive: false });

    await expect(
      handler.execute(
        new RoomStatusUpdateCommand(
          generateUuid(),
          generateUuid(),
          RoomStatus.MAINTENANCE,
        ),
      ),
    ).rejects.toBeInstanceOf(RoomNotFoundException);
  });
});
