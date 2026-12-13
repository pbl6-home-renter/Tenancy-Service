import { ValidationException } from 'shared/domain/exceptions/validation.exception';

/** Mirrors Payment's calculator without cross-service imports; bigint keeps aggregate VND exact. */
export class RevenueCollectionCalculator {
  static calculate(
    totalAmount: string,
    collectedAmount: string,
    refundedAmount: string,
  ) {
    const total = this.amount(totalAmount);
    const collected = this.amount(collectedAmount);
    const refunded = this.amount(refundedAmount);
    if (refunded > collected)
      throw new ValidationException('Refunds exceed collected amount');
    const remaining = total > collected ? total - collected : 0n;
    const excess =
      collected > total + refunded ? collected - total - refunded : 0n;
    return {
      collectedAmount: collected.toString(),
      refundedAmount: refunded.toString(),
      netCollectedAmount: (collected - refunded).toString(),
      outstandingAmount: remaining.toString(),
      excessAmount: excess.toString(),
      collectionStatus:
        collected >= total
          ? ('paid' as const)
          : collected === 0n
            ? ('unpaid' as const)
            : ('partial' as const),
    };
  }

  private static amount(value: string): bigint {
    if (typeof value !== 'string' || !/^[0-9]+$/.test(value)) {
      throw new ValidationException(
        'Money must be a non-negative integer VND string',
      );
    }
    return BigInt(value);
  }
}
