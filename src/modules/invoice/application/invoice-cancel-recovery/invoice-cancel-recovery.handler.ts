import { Inject, Injectable, Logger } from '@nestjs/common';
import { INVOICE_DI_TOKEN } from '../../invoice.di-token';
import type { InvoiceCancelRecoveryScanPort } from '../ports/invoice-cancel-recovery-scan.port';
import { InvoiceCancelService } from '../services/invoice-cancel.service';
import { InvoiceCancelRecoveryConstant } from './invoice-cancel-recovery.constant';

@Injectable()
export class InvoiceCancelRecoveryHandler {
  private readonly logger = new Logger(InvoiceCancelRecoveryHandler.name);

  constructor(
    @Inject(INVOICE_DI_TOKEN.CANCEL_RECOVERY_SCAN)
    private readonly scan: InvoiceCancelRecoveryScanPort,
    private readonly cancellation: InvoiceCancelService,
  ) {}

  async execute(now: Date = new Date()): Promise<void> {
    const { STALE_AFTER_MS, BATCH_SIZE } = InvoiceCancelRecoveryConstant;
    const staleBefore = new Date(now.getTime() - STALE_AFTER_MS);
    const candidates = await this.scan.findPendingBefore(
      staleBefore,
      BATCH_SIZE,
    );
    await Promise.all(
      candidates.map(async (operation) => {
        try {
          await this.cancellation.recover(operation, staleBefore);
        } catch (error) {
          this.logger.error(
            `Cancellation recovery failed for ${operation.requestId}: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }),
    );
  }
}
