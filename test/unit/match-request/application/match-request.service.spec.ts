import { MatchRequestService } from 'modules/match-request/application/match-request.service';
import { MatchRequestEntity } from 'modules/match-request/domain/entities/match-request.entity';
import { MatchRequestStatus } from 'modules/match-request/domain/enums/match-request-status.enum';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

describe('match request service', () => {
  const requesterId = generateUuid();
  const targetId = generateUuid();
  const profile = { id: generateUuid(), tenantId: targetId, isVisible: true };
  const requests = {
    findByRequestKey: jest.fn(),
    insertOrFind: jest.fn(),
    findByIdForUpdate: jest.fn(),
    save: jest.fn(),
  };
  const pages = { findPage: jest.fn() };
  const profiles = { findDiscoverableByTenantId: jest.fn() };
  const tenantUsers = { existsByUserId: jest.fn() };
  const tenants = {
    isLocked: jest.fn(),
    findActive: jest.fn(
      async (ids: string[]) =>
        new Map(
          ids.map((id) => [
            id.toLowerCase(),
            { id, name: 'Tenant', avatarUrl: null },
          ]),
        ),
    ),
    findByIds: jest.fn(
      async (ids: string[]) =>
        new Map(
          ids.map((id) => [
            id.toLowerCase(),
            { id, name: 'Tenant', avatarUrl: null },
          ]),
        ),
    ),
  };
  const unitOfWork = {
    run: jest.fn(
      async (work: (context: { kind: 'transaction' }) => Promise<unknown>) =>
        work({ kind: 'transaction' }),
    ),
  };
  const outbox = { append: jest.fn() };
  const service = new MatchRequestService(
    requests as never,
    pages as never,
    profiles as never,
    tenants as never,
    unitOfWork as never,
    outbox as never,
    tenantUsers,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    tenantUsers.existsByUserId.mockResolvedValue(true);
    tenants.isLocked.mockResolvedValue(false);
    requests.findByRequestKey.mockResolvedValue(null);
    profiles.findDiscoverableByTenantId.mockResolvedValue(profile);
    requests.insertOrFind.mockImplementation(
      async (request: MatchRequestEntity) => ({ request, created: true }),
    );
  });

  it('creates once, emits to the target, and replays the same key without another notification', async () => {
    const key = generateUuid();
    const created = await service.create(requesterId, targetId, key);
    expect(created.status).toBe(MatchRequestStatus.PENDING);
    expect(outbox.append).toHaveBeenCalledTimes(1);
    expect(outbox.append.mock.calls[0][0][0].payload).toMatchObject({
      recipientUserId: targetId,
      actorUserId: requesterId,
      actorDisplayName: 'Tenant',
    });

    requests.findByRequestKey.mockResolvedValue(
      MatchRequestEntity.reconstitute({
        id: created.id,
        requesterId,
        targetId,
        idempotencyKey: key,
        status: MatchRequestStatus.ACCEPTED,
      }),
    );
    const replay = await service.create(requesterId, targetId, key);
    expect(replay.id).toBe(created.id);
    expect(replay.status).toBe(MatchRequestStatus.ACCEPTED);
    expect(outbox.append).toHaveBeenCalledTimes(1);
    expect(requests.insertOrFind).toHaveBeenCalledTimes(1);
  });

  it('rejects a hidden target inside the transaction and never emits', async () => {
    profiles.findDiscoverableByTenantId.mockResolvedValueOnce(null);
    await expect(
      service.create(requesterId, targetId, generateUuid()),
    ).rejects.toMatchObject({
      code: 'ROOMMATE_PROFILE_NOT_FOUND',
    });
    expect(requests.insertOrFind).toHaveBeenCalledTimes(1);
    expect(outbox.append).not.toHaveBeenCalled();
  });

  it('returns a concurrent same-key creation before rechecking profile visibility', async () => {
    const key = generateUuid();
    const existing = MatchRequestEntity.reconstitute({
      id: generateUuid(),
      requesterId,
      targetId,
      idempotencyKey: key,
      status: MatchRequestStatus.PENDING,
    });
    requests.insertOrFind.mockResolvedValueOnce({
      request: existing,
      created: false,
    });
    profiles.findDiscoverableByTenantId.mockResolvedValueOnce(null);
    const replay = await service.create(requesterId, targetId, key);
    expect(replay.id).toBe(existing.id);
    expect(profiles.findDiscoverableByTenantId).not.toHaveBeenCalled();
    expect(outbox.append).not.toHaveBeenCalled();
  });

  it('fails closed when the requester or target account is inactive', async () => {
    tenants.findActive.mockResolvedValueOnce(new Map());
    await expect(
      service.create(requesterId, targetId, generateUuid()),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(requests.findByRequestKey).not.toHaveBeenCalled();

    tenants.findActive
      .mockResolvedValueOnce(
        new Map([
          [
            requesterId.toLowerCase(),
            {
              id: requesterId,
              name: 'Tenant',
              avatarUrl: null,
            },
          ],
        ]),
      )
      .mockResolvedValueOnce(new Map());
    await expect(
      service.create(requesterId, targetId, generateUuid()),
    ).rejects.toMatchObject({ code: 'ROOMMATE_PROFILE_NOT_FOUND' });
    expect(requests.insertOrFind).toHaveBeenCalledTimes(1);
    expect(outbox.append).not.toHaveBeenCalled();
  });

  it('includes requester and target summaries in the paginated list', async () => {
    const request = MatchRequestEntity.create(
      requesterId,
      targetId,
      generateUuid(),
    );
    const pagination = {
      type: 'offset' as const,
      pageNo: 1,
      pageSize: 20,
      totalItems: 1,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    };
    pages.findPage.mockResolvedValueOnce({ data: [request], pagination });

    const result = await service.list(requesterId, {
      pageNo: 1,
      pageSize: 20,
    });

    expect(result).toEqual({
      data: [
        {
          request,
          counterpartUnavailable: false,
          requester: { id: requesterId, name: 'Tenant', avatarUrl: null },
          target: { id: targetId, name: 'Tenant', avatarUrl: null },
        },
      ],
      pagination,
    });
    expect(tenants.findActive).toHaveBeenCalledWith([requesterId]);
    expect(tenants.findActive).toHaveBeenCalledWith([targetId]);
  });

  it('lists requests with locked or unavailable participants without failing the page', async () => {
    const request = MatchRequestEntity.create(
      requesterId,
      targetId,
      generateUuid(),
    );
    const pagination = {
      type: 'offset' as const,
      pageNo: 1,
      pageSize: 20,
      totalItems: 1,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    };
    pages.findPage.mockResolvedValueOnce({ data: [request], pagination });
    const actorSummary = new Map([
      [requesterId, { id: requesterId, name: 'Tenant', avatarUrl: null }],
    ]);
    tenants.findActive
      .mockResolvedValueOnce(actorSummary)
      .mockResolvedValueOnce(new Map());

    const withLocked = await service.list(requesterId, {
      pageNo: 1,
      pageSize: 20,
    });
    expect(withLocked.data[0]).toEqual({
      request,
      requester: { id: requesterId, name: 'Tenant', avatarUrl: null },
      target: { id: targetId, name: 'Unavailable user', avatarUrl: null },
      counterpartUnavailable: true,
    });

    // Even when Identity has no summary at all, fall back instead of returning 404.
    pages.findPage.mockResolvedValueOnce({ data: [request], pagination });
    tenants.findActive
      .mockResolvedValueOnce(actorSummary)
      .mockResolvedValueOnce(new Map());
    const withMissing = await service.list(requesterId, {
      pageNo: 1,
      pageSize: 20,
    });
    expect(withMissing.data[0]).toEqual({
      request,
      requester: { id: requesterId, name: 'Tenant', avatarUrl: null },
      target: { id: targetId, name: 'Unavailable user', avatarUrl: null },
      counterpartUnavailable: true,
    });
    expect(request.status).toBe(MatchRequestStatus.PENDING);
    expect(requests.save).not.toHaveBeenCalled();
    expect(outbox.append).not.toHaveBeenCalled();
  });

  it('rejects reuse of an idempotency key for a different target', async () => {
    const key = generateUuid();
    requests.findByRequestKey.mockResolvedValue(
      MatchRequestEntity.create(requesterId, generateUuid(), key),
    );
    await expect(
      service.create(requesterId, targetId, key),
    ).rejects.toMatchObject({
      code: 'IDEMPOTENCY_KEY_REUSED',
    });
    expect(requests.insertOrFind).not.toHaveBeenCalled();
  });

  it('persists and emits only on the first transition', async () => {
    const request = MatchRequestEntity.create(
      requesterId,
      targetId,
      generateUuid(),
    );
    request.pullDomainEvents();
    requests.findByIdForUpdate.mockResolvedValue(request);
    await service.transition(targetId, request.id, MatchRequestStatus.REJECTED);
    await service.transition(targetId, request.id, MatchRequestStatus.REJECTED);
    expect(requests.save).toHaveBeenCalledTimes(1);
    expect(outbox.append).toHaveBeenCalledTimes(1);
    expect(outbox.append.mock.calls[0][0][0].payload).toMatchObject({
      recipientUserId: requesterId,
      actorUserId: targetId,
      actorDisplayName: 'Tenant',
    });
  });
  it('blocks a new request without projection in its transaction, even when Identity is active', async () => {
    tenantUsers.existsByUserId.mockResolvedValue(false);
    await expect(
      service.create(requesterId, targetId, generateUuid()),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'MATCH_REQUEST_COUNTERPART_UNAVAILABLE',
    });
    expect(tenantUsers.existsByUserId).toHaveBeenCalledWith(targetId, {
      kind: 'transaction',
    });
    expect(profiles.findDiscoverableByTenantId).not.toHaveBeenCalled();
    expect(outbox.append).not.toHaveBeenCalled();
  });

  it('returns 409 for an Identity-locked tenant while its projection event is delayed', async () => {
    tenants.findActive
      .mockResolvedValueOnce(
        new Map([
          [
            requesterId.toLowerCase(),
            {
              id: requesterId,
              name: 'Tenant',
              avatarUrl: null,
            },
          ],
        ]),
      )
      .mockResolvedValueOnce(new Map());
    tenants.isLocked.mockResolvedValueOnce(true);
    await expect(
      service.create(requesterId, targetId, generateUuid()),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'MATCH_REQUEST_COUNTERPART_UNAVAILABLE',
    });
    expect(outbox.append).not.toHaveBeenCalled();
  });

  it.each([MatchRequestStatus.ACCEPTED, MatchRequestStatus.REJECTED])(
    'keeps pending unchanged on blocked %s, then permits the same request after unlock',
    async (next) => {
      const request = MatchRequestEntity.reconstitute({
        requesterId,
        targetId,
        idempotencyKey: generateUuid(),
      });
      requests.findByIdForUpdate.mockResolvedValue(request);
      tenantUsers.existsByUserId.mockResolvedValueOnce(false);
      await expect(
        service.transition(targetId, request.id, next),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: 'MATCH_REQUEST_COUNTERPART_UNAVAILABLE',
      });
      expect(request.status).toBe(MatchRequestStatus.PENDING);
      expect(request.respondedAt).toBeNull();
      expect(request.pullDomainEvents()).toEqual([]);
      expect(requests.save).not.toHaveBeenCalled();
      expect(outbox.append).not.toHaveBeenCalled();
      expect(tenantUsers.existsByUserId).toHaveBeenCalledWith(requesterId, {
        kind: 'transaction',
      });
      await service.transition(targetId, request.id, next);
      expect(request.status).toBe(next);
      expect(profiles.findDiscoverableByTenantId).not.toHaveBeenCalled();
      expect(requests.save).toHaveBeenCalledTimes(1);
      expect(outbox.append).toHaveBeenCalledTimes(1);
    },
  );

  it('checks actor permissions before disclosing counterpart availability', async () => {
    const request = MatchRequestEntity.reconstitute({
      requesterId,
      targetId,
      idempotencyKey: generateUuid(),
    });
    requests.findByIdForUpdate.mockResolvedValue(request);
    tenantUsers.existsByUserId.mockResolvedValue(false);
    await expect(
      service.transition(requesterId, request.id, MatchRequestStatus.ACCEPTED),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(tenantUsers.existsByUserId).not.toHaveBeenCalled();
    expect(requests.save).not.toHaveBeenCalled();
    expect(outbox.append).not.toHaveBeenCalled();
  });

  it('preserves terminal replay/errors, create replay and withdraw with an unavailable counterpart', async () => {
    const key = generateUuid();
    const request = MatchRequestEntity.reconstitute({
      requesterId,
      targetId,
      idempotencyKey: key,
      status: MatchRequestStatus.ACCEPTED,
    });
    requests.findByIdForUpdate.mockResolvedValue(request);
    requests.findByRequestKey.mockResolvedValue(request);
    tenantUsers.existsByUserId.mockResolvedValue(false);
    expect(
      await service.transition(
        targetId,
        request.id,
        MatchRequestStatus.ACCEPTED,
      ),
    ).toBe(request);
    await expect(
      service.transition(targetId, request.id, MatchRequestStatus.REJECTED),
    ).rejects.toMatchObject({ code: 'MATCH_REQUEST_NOT_PENDING' });
    expect(await service.create(requesterId, targetId, key)).toBe(request);
    expect(tenantUsers.existsByUserId).not.toHaveBeenCalled();
    const pending = MatchRequestEntity.reconstitute({
      requesterId,
      targetId,
      idempotencyKey: generateUuid(),
    });
    requests.findByIdForUpdate.mockResolvedValue(pending);
    await service.transition(
      requesterId,
      pending.id,
      MatchRequestStatus.WITHDRAWN,
    );
    expect(pending.status).toBe(MatchRequestStatus.WITHDRAWN);
    expect(tenantUsers.existsByUserId).not.toHaveBeenCalled();
    expect(outbox.append).toHaveBeenCalledTimes(1);
  });
});
