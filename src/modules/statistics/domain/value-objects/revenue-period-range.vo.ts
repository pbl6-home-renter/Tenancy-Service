import { ValidationException } from 'shared/domain/exceptions/validation.exception';

export class RevenuePeriodRange {
  static readonly PATTERN = /^(?!0000)[0-9]{4}-(0[1-9]|1[0-2])$/;
  private constructor(
    readonly periods: readonly string[],
    readonly debtPeriod: string,
  ) {}

  get from(): string {
    return this.periods[0];
  }
  get to(): string {
    return this.periods[this.periods.length - 1];
  }

  static create(
    from?: string,
    to?: string,
    debtPeriod?: string,
    now = new Date(),
  ): RevenuePeriodRange {
    if ((from === undefined) !== (to === undefined)) {
      throw new ValidationException('from and to must be supplied together');
    }
    if (from === undefined) {
      const parts = new Intl.DateTimeFormat('en', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
      }).formatToParts(now);
      to = `${parts.find((part) => part.type === 'year')!.value}-${parts.find((part) => part.type === 'month')!.value}`;
      from = this.format(this.index(to) - 5);
    }
    const start = this.index(from);
    const end = this.index(to!);
    if (end < start || end - start >= 24) {
      throw new ValidationException(
        'Select an inclusive range of 1-24 invoice periods',
      );
    }
    const debt = debtPeriod ?? to!;
    const debtIndex = this.index(debt);
    if (debtIndex < start || debtIndex > end) {
      throw new ValidationException(
        'debtPeriod must be within the selected range',
      );
    }
    return new RevenuePeriodRange(
      Array.from({ length: end - start + 1 }, (_, offset) =>
        this.format(start + offset),
      ),
      debt,
    );
  }

  private static index(period: string): number {
    if (typeof period !== 'string' || !this.PATTERN.test(period)) {
      throw new ValidationException(
        'Invoice periods must use YYYY-MM with years 0001-9999',
      );
    }
    return Number(period.slice(0, 4)) * 12 + Number(period.slice(5)) - 1;
  }

  private static format(index: number): string {
    return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;
  }
}
