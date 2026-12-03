import { createContract } from '../../contract/support/contract-link.fixture';
import { InvoiceGenerationService } from 'modules/invoice/application/services/invoice-generation.service';
import { InvoiceGenerateCommand } from 'modules/invoice/application/commands/invoice-generate/invoice-generate.command';
import { InvoiceGenerateOutcomeKind } from 'modules/invoice/application/commands/invoice-generate/invoice-generate.result';
import { InvoiceEntity } from 'modules/invoice/domain/entities/invoice.entity';
import { InvoiceStatus } from 'modules/invoice/domain/enums/invoice-status.enum';
import { ReadingPeriod } from 'modules/meter-reading/domain/value-objects/reading-period.vo';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';

describe('InvoiceGenerationService invoice preservation', () => {
  function setup() {
    const buildingId = generateUuid();
    const contract = createContract();
    const contractId = contract.id;
    const contracts = { findByIdForUpdate: jest.fn(async () => contract) };
    const invoices = {
      findOpenByContractPeriod: jest.fn(),
      findLatestVoidByContractPeriod: jest.fn(),
      save: jest.fn(),
    };
    const calculationLoader = { calculate: jest.fn() };
    const persistence = { saveWithEvents: jest.fn() };
    const context: TransactionContext = { kind: 'transaction' };
    const unitOfWork = {
      run: async <T>(work: (ctx: TransactionContext) => Promise<T>) =>
        work(context),
    };
    const service = new InvoiceGenerationService(
      contracts as never,
      invoices as never,
      unitOfWork,
      calculationLoader as never,
      persistence as never,
    );
    const command = new InvoiceGenerateCommand(
      generateUuid(),
      buildingId,
      ReadingPeriod.create('2026-11'),
    );
    const invoice = InvoiceEntity.create({
      contractId,
      period: '2026-11',
      calculation: {
        rentUnitPrice: null,
        rentProrateRatio: null,
        rentAmount: '3000000',
        breakdown: [],
      },
    });
    invoice.updateExtras(
      [{ name: 'One-off fee', amount: '10000' }],
      'Keep this note',
    );
    return {
      contracts,
      invoices,
      calculationLoader,
      persistence,
      service,
      command,
      invoice,
      contractId,
      context,
    };
  }

  it('skips an issued invoice before loading calculation, recalculating, saving or producing events', async () => {
    const s = setup();
    s.invoice.issue(new Date('2026-11-30T00:00:00.000Z'));
    s.invoice.pullDomainEvents();
    const recalculate = jest.spyOn(s.invoice, 'recalculate');
    const before = {
      rentAmount: s.invoice.rentAmount,
      breakdown: s.invoice.breakdown,
      totalAmount: s.invoice.totalAmount,
      otherFees: s.invoice.otherFees,
      note: s.invoice.note,
      issuedAt: s.invoice.issuedAt,
      updatedAt: new Date(s.invoice.updatedAt),
    };
    s.invoices.findOpenByContractPeriod.mockResolvedValue(s.invoice);
    await expect(
      s.service.generate(s.contractId, s.command),
    ).resolves.toBeNull();
    expect(s.invoices.findOpenByContractPeriod).toHaveBeenCalledWith(
      s.contractId,
      '2026-11',
      s.context,
    );
    expect(s.calculationLoader.calculate).not.toHaveBeenCalled();
    expect(recalculate).not.toHaveBeenCalled();
    expect(s.persistence.saveWithEvents).not.toHaveBeenCalled();
    expect(s.invoices.save).not.toHaveBeenCalled();
    expect(s.invoices.findLatestVoidByContractPeriod).not.toHaveBeenCalled();
    expect(s.invoice.status).toBe(InvoiceStatus.ISSUED);
    expect(s.invoice).toMatchObject(before);
    expect(s.invoice.pullDomainEvents()).toEqual([]);
  });

  it('recalculates pending invoices while retaining otherFees and note', async () => {
    const s = setup();
    s.invoice.pullDomainEvents();
    s.invoices.findOpenByContractPeriod.mockResolvedValue(s.invoice);
    s.calculationLoader.calculate.mockResolvedValue({
      rentUnitPrice: null,
      rentProrateRatio: null,
      rentAmount: '1500000.0000',
      breakdown: [],
    });
    const result = await s.service.generate(s.contractId, s.command);
    expect(result).toMatchObject({
      kind: InvoiceGenerateOutcomeKind.RECALCULATED,
      item: { invoiceId: s.invoice.id, totalAmount: '1510000' },
    });
    expect(s.calculationLoader.calculate).toHaveBeenCalledTimes(1);
    expect(s.persistence.saveWithEvents).toHaveBeenCalledWith(
      s.invoice,
      s.context,
    );
    expect(s.invoice.otherFees).toEqual([
      { name: 'One-off fee', amount: '10000.0000' },
    ]);
    expect(s.invoice.note).toBe('Keep this note');
    expect(s.invoice.status).toBe(InvoiceStatus.PENDING);
    expect(
      s.invoice.pullDomainEvents().map((event) => event.eventType),
    ).toEqual(['invoice.recalculated']);
  });
});
