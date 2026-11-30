import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ContractTypeormEntity } from 'modules/contract/infrastructure/persistence/contract.entity';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import {
  InvoicePaymentContextPort,
  InvoicePaymentContextRecord,
} from '../../application/ports/invoice-payment-context.port';
import { InvoiceTypeormEntity } from './invoice.typeorm-entity';

@Injectable()
export class TypeOrmInvoicePaymentContextAdapter implements InvoicePaymentContextPort {
  constructor(
    @InjectRepository(InvoiceTypeormEntity)
    private readonly invoices: Repository<InvoiceTypeormEntity>,
  ) {}

  async findById(invoiceId: Uuid): Promise<InvoicePaymentContextRecord | null> {
    // Deliberately independent of current contract membership and public visibility.
    const row = await this.invoices
      .createQueryBuilder('invoice')
      .innerJoin(
        ContractTypeormEntity,
        'contract',
        'contract.id = invoice.contractId',
      )
      .select('invoice.id', 'invoiceId')
      .addSelect('invoice.totalAmount', 'totalAmount')
      .addSelect('invoice.status', 'invoiceStatus')
      .addSelect('contract.landlordId', 'landlordId')
      .addSelect('invoice.issuedTenantIds', 'issuedTenantIds')
      .where('invoice.id = :invoiceId', { invoiceId })
      .andWhere('invoice.isDeleted = false')
      .andWhere('contract.isDeleted = false')
      .getRawOne<InvoicePaymentContextRecord>();
    return row ?? null;
  }
}
