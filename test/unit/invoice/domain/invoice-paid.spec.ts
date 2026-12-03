import { InvoiceEntity } from 'modules/invoice/domain/entities/invoice.entity';
import { InvoiceMapper } from 'modules/invoice/infrastructure/persistence/mappers/invoice.mapper';
import { InvoiceStatus } from 'modules/invoice/domain/enums/invoice-status.enum';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';

function issued() {
  const invoice = InvoiceEntity.create({
    contractId: generateUuid(),
    period: '2026-11',
    calculation: {
      rentUnitPrice: null,
      rentProrateRatio: null,
      rentAmount: '100',
      breakdown: [],
    },
  });
  invoice.issue(new Date('2026-11-01'));
  invoice.pullDomainEvents();
  return invoice;
}

describe('Invoice paid invariants', () => {
  it('rejects all edits/cancellation of paid with the paid error, while reissue keeps its existing code', () => {
    const invoice = issued();
    invoice.markPaid(generateUuid());
    const operations = [
      () => invoice.updateExtras([], null),
      () =>
        invoice.recalculate({
          rentUnitPrice: null,
          rentProrateRatio: null,
          rentAmount: '200',
          breakdown: [],
        }),
      () => invoice.void('Incorrect amount'),
    ];
    for (const operation of operations) {
      expect(operation).toThrow(
        expect.objectContaining({ code: 'INVOICE_ALREADY_PAID' }),
      );
    }
    expect(() => invoice.issue()).toThrow(
      expect.objectContaining({ code: 'INVOICE_NOT_PENDING' }),
    );
    expect(invoice.status).toBe(InvoiceStatus.PAID);
    expect(invoice.totalAmount).toBe('100');
  });

  it('preserves issuedAt, copies the collection time, round trips through persistence and is idempotent', () => {
    const invoice = issued();
    const actor = generateUuid();
    const now = new Date('2026-11-29');
    invoice.markPaid(actor, now);
    now.setFullYear(2030);
    expect(invoice.paidAt).toEqual(new Date('2026-11-29'));
    expect(invoice.issuedAt).toEqual(new Date('2026-11-01'));
    const persisted = InvoiceMapper.toPersistence(invoice);
    const restored = InvoiceMapper.toDomain(persisted);
    expect(restored.paidAt).toEqual(invoice.paidAt);
    expect(restored.paidBy).toBe(actor);
    const updatedAt = new Date(restored.updatedAt);
    restored.markPaid(generateUuid(), new Date('2030-01-01'));
    expect(restored.updatedAt).toEqual(updatedAt);
    expect(restored.paidBy).toBe(actor);
    expect(restored.paidAt).toEqual(invoice.paidAt);
    expect(restored.pullDomainEvents()).toEqual([]);
    expect(invoice.pullDomainEvents().map((e) => e.eventType)).toEqual([
      'invoice.marked-paid',
    ]);
  });

  it('blocks editing, recalculation, issuing and cancellation with appropriate errors', () => {
    const invoice = issued();
    invoice.markPaid(generateUuid());
    for (const operation of [
      () => invoice.updateExtras([], null),
      () =>
        invoice.recalculate({
          rentUnitPrice: null,
          rentProrateRatio: null,
          rentAmount: '200',
          breakdown: [],
        }),
      () => invoice.void('Reason'),
    ]) {
      expect(operation).toThrow(
        expect.objectContaining({ code: 'INVOICE_ALREADY_PAID' }),
      );
    }
    expect(() => invoice.issue()).toThrow(
      expect.objectContaining({ code: 'INVOICE_NOT_PENDING' }),
    );
  });

  it.each([
    { paidAt: null },
    { paidBy: null },
    { paidBy: 'invalid' as Uuid },
    { paidAt: new Date('invalid') },
    { paidAt: new Date('2026-10-01') },
    { issuedAt: null },
    { status: InvoiceStatus.ISSUED },
    { status: InvoiceStatus.VOID },
    { status: InvoiceStatus.PENDING, issuedAt: null },
  ])('rejects inconsistent persisted collection metadata: %p', (patch) => {
    const invoice = issued();
    invoice.markPaid(generateUuid());
    const raw = { ...InvoiceMapper.toPersistence(invoice), ...patch };
    expect(() => InvoiceMapper.toDomain(raw)).toThrow();
  });

  it('rejects invalid actor/time without mutating an issued invoice', () => {
    const invoice = issued();
    expect(() => invoice.markPaid('invalid' as Uuid)).toThrow();
    expect(() =>
      invoice.markPaid(generateUuid(), new Date('2026-10-01')),
    ).toThrow();
    expect(invoice.status).toBe(InvoiceStatus.ISSUED);
    expect(invoice.paidAt).toBeNull();
    expect(invoice.pullDomainEvents()).toEqual([]);
  });
});
