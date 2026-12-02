import { ChatContactListInternalQueryHandler } from 'modules/chat-contact/application/queries/chat-contact-list-internal/chat-contact-list-internal.query.handler';
import { ChatContactListInternalQuery } from 'modules/chat-contact/application/queries/chat-contact-list-internal/chat-contact-list-internal.query';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

it('returns the full relation read model without page limits', async () => {
  const caller = generateUuid(),
    ids = Array.from({ length: 150 }, () => generateUuid());
  const findRelatedUserIds = jest.fn().mockResolvedValue(ids);
  const handler = new ChatContactListInternalQueryHandler({
    findRelatedUserIds,
  });
  expect(await handler.execute(new ChatContactListInternalQuery(caller))).toBe(
    ids,
  );
  expect(findRelatedUserIds).toHaveBeenCalledWith(caller);
});
