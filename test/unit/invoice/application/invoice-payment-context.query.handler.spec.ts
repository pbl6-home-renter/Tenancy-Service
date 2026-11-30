import { InvoicePaymentContextQueryHandler } from 'modules/invoice/application/queries/invoice-payment-context/invoice-payment-context.query.handler';
import { InvoicePaymentContextQuery } from 'modules/invoice/application/queries/invoice-payment-context/invoice-payment-context.query';
import {
  InvoicePaymentAction,
  InvoicePaymentContextRecord,
} from 'modules/invoice/application/ports/invoice-payment-context.port';
import { InvoiceStatus } from 'modules/invoice/domain/enums/invoice-status.enum';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';

const landlordId = generateUuid(),
  tenantId = generateUuid(),
  outsider = generateUuid();
const invoiceId = generateUuid();
const actions = Object.values(InvoicePaymentAction);
const states = Object.values(InvoiceStatus);

function setup(status: InvoiceStatus, snapshot: Uuid[] | null) {
  const record: InvoicePaymentContextRecord = {
    invoiceId,
    landlordId,
    totalAmount: '9007199254740993',
    invoiceStatus: status,
    issuedTenantIds: snapshot,
  };
  const findById = jest.fn(
    async (): Promise<InvoicePaymentContextRecord | null> => record,
  );
  const handler = new InvoicePaymentContextQueryHandler({ findById });
  const execute = (actorId: Uuid, action: InvoicePaymentAction) =>
    handler.execute(new InvoicePaymentContextQuery(invoiceId, actorId, action));
  return { handler, execute, findById };
}

describe('internal Payment invoice context permissions', () => {
  it.each(states)(
    'returns actual %s to the owner for all actions without applying Payment collection rules',
    async (status) => {
      const { execute } = setup(
        status,
        status === InvoiceStatus.PENDING ? null : [tenantId],
      );
      for (const action of actions) {
        expect(await execute(landlordId, action)).toMatchObject({
          invoiceId,
          landlordId,
          totalAmount: '9007199254740993',
          invoiceStatus: status,
        });
      }
    },
  );

  it.each([InvoiceStatus.ISSUED, InvoiceStatus.PAID, InvoiceStatus.VOID])(
    'grants snapshot tenants read/create_qr on %s and hides write',
    async (status) => {
      const { execute } = setup(status, [tenantId]);
      for (const action of [
        InvoicePaymentAction.READ,
        InvoicePaymentAction.CREATE_QR,
      ]) {
        expect(await execute(tenantId, action)).toMatchObject({
          invoiceStatus: status,
          tenantIds: [tenantId],
          tenantSnapshotAvailable: true,
        });
      }
      await expect(
        execute(tenantId, InvoicePaymentAction.WRITE),
      ).rejects.toMatchObject({ statusCode: 404, code: 'INVOICE_NOT_FOUND' });
    },
  );

  it.each(states)(
    'hides %s from other landlords and tenants outside the snapshot for every action',
    async (status) => {
      const { execute } = setup(
        status,
        status === InvoiceStatus.PENDING ? null : [tenantId],
      );
      for (const action of actions) {
        await expect(execute(outsider, action)).rejects.toMatchObject({
          statusCode: 404,
          code: 'INVOICE_NOT_FOUND',
        });
      }
    },
  );

  it.each([{ snapshot: null }, { snapshot: [] }] as {
    snapshot: Uuid[] | null;
  }[])(
    'distinguishes missing and empty snapshots for the owner and grants no tenant access (%j)',
    async ({ snapshot }) => {
      const { execute } = setup(InvoiceStatus.ISSUED, snapshot);
      expect(
        await execute(landlordId, InvoicePaymentAction.READ),
      ).toMatchObject({
        tenantIds: [],
        tenantSnapshotAvailable: snapshot !== null,
      });
      for (const action of actions)
        await expect(execute(tenantId, action)).rejects.toMatchObject({
          code: 'INVOICE_NOT_FOUND',
        });
    },
  );

  it('returns the same 404 for an absent invoice and uses UUID identity regardless of case', async () => {
    const { execute, findById } = setup(InvoiceStatus.ISSUED, [tenantId]);
    await expect(
      execute(tenantId.toUpperCase() as Uuid, InvoicePaymentAction.READ),
    ).resolves.toMatchObject({ invoiceId });
    findById.mockResolvedValue(null);
    await expect(
      execute(landlordId, InvoicePaymentAction.READ),
    ).rejects.toMatchObject({ statusCode: 404, code: 'INVOICE_NOT_FOUND' });
  });
});
