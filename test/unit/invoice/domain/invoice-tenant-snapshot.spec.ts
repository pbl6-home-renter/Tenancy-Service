import { InvoiceEntity } from 'modules/invoice/domain/entities/invoice.entity';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';

function pending() {
  return InvoiceEntity.create({
    contractId: generateUuid(),
    period: '2026-11',
    calculation: {
      rentUnitPrice: null,
      rentProrateRatio: null,
      rentAmount: '100',
      breakdown: [],
    },
  });
}

it('captures once at issue, copies and deduplicates UUIDs, and preserves snapshots through paid/void', () => {
  for (const transition of ['paid', 'void']) {
    const invoice = pending();
    expect(invoice.issuedTenantIds).toBeNull();
    const tenantId = generateUuid();
    const tenants = [tenantId, tenantId];
    invoice.issue(new Date(), tenants);
    tenants.push(generateUuid());
    expect(invoice.issuedTenantIds).toEqual([tenantId]);
    (invoice.issuedTenantIds as Uuid[]).push(generateUuid());
    expect(invoice.issuedTenantIds).toEqual([tenantId]);
    if (transition === 'paid') invoice.markPaid(generateUuid());
    else invoice.void('Correction');
    expect(invoice.issuedTenantIds).toEqual([tenantId]);
    expect(() => invoice.issue(new Date(), [])).toThrow();
    expect(invoice.issuedTenantIds).toEqual([tenantId]);
  }
});

it('captures an empty snapshot and rejects invalid IDs before changing status', () => {
  const invoice = pending();
  expect(() => invoice.issue(new Date(), ['invalid' as Uuid])).toThrow();
  expect(invoice.status).toBe('pending');
  expect(invoice.issuedTenantIds).toBeNull();
  invoice.issue();
  expect(invoice.issuedTenantIds).toEqual([]);
});
