import { InvoiceStatus } from '../domain/enums/invoice-status.enum';

export function invoiceRemainingAmount(
  status: InvoiceStatus,
  total: string,
  collected?: string,
): string | null {
  if (status === InvoiceStatus.PAID || status === InvoiceStatus.VOID)
    return '0';
  if (collected === undefined) return null;
  const outstanding = BigInt(total) - BigInt(collected);
  return outstanding > 0n ? outstanding.toString() : '0';
}
