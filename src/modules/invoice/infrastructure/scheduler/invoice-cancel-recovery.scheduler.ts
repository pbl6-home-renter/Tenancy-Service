import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InvoiceCancelRecoveryConstant } from '../../application/invoice-cancel-recovery/invoice-cancel-recovery.constant';
import { InvoiceCancelRecoveryHandler } from '../../application/invoice-cancel-recovery/invoice-cancel-recovery.handler';

@Injectable()
export class InvoiceCancelRecoveryScheduler
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(InvoiceCancelRecoveryScheduler.name);
  private timer?: NodeJS.Timeout;
  private inFlight?: Promise<void>;

  constructor(private readonly handler: InvoiceCancelRecoveryHandler) {}

  onModuleInit(): void {
    this.timer = setInterval(
      () => this.tick(),
      InvoiceCancelRecoveryConstant.INTERVAL_MS,
    );
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.inFlight;
  }

  private tick(): void {
    if (this.inFlight) return;
    this.inFlight = this.handler
      .execute()
      .catch((error: unknown) =>
        this.logger.error(
          error instanceof Error ? error.message : String(error),
        ),
      )
      .finally(() => {
        this.inFlight = undefined;
      });
  }
}
