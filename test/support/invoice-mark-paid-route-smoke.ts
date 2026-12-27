import 'reflect-metadata';
import assert from 'node:assert/strict';
import { UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { InvoiceController } from 'modules/invoice/presentation/http/controllers/invoice.controller';
import { INTERNAL_HTTP_DI_TOKEN } from 'shared/application/di-tokens';
import { PeerService } from 'shared/application/http/peer-service.enum';
import { InvoiceDetailQuery } from 'modules/invoice/application/queries/invoice-detail/invoice-detail.query';
import { InvoiceEntity } from 'modules/invoice/domain/entities/invoice.entity';
import { JwtAuthGuard } from 'shared/presentation/guards/jwt-auth.guard';
import { RolesGuard } from 'shared/presentation/guards/roles.guard';
import { ActiveUserGuard } from 'shared/presentation/guards/active-user.guard';
import { AccessTokenVerifier } from 'shared/infrastructure/security/access-token-verifier.service';
import { ResponseTransformInterceptor } from 'shared/presentation/http/interceptors/response-transform.interceptor';
import { LoggingExceptionFilter } from 'shared/presentation/http/filters/error-handling-exception.filter';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { UserStatus } from 'shared/domain/enums/user-status.enum';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

async function main() {
  const user = {
    id: generateUuid(),
    role: UserRole.LANDLORD,
    status: UserStatus.ACTIVE,
  };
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
  let commands = 0;
  const module = await Test.createTestingModule({
    controllers: [InvoiceController],
    providers: [
      {
        provide: CommandBus,
        useValue: {},
      },
      {
        provide: INTERNAL_HTTP_DI_TOKEN.CLIENT,
        useValue: {
          post: async (service: PeerService, path: string, body: unknown) => {
            assert.equal(service, PeerService.PAYMENT);
            assert.equal(
              path,
              `/internal/payments/invoice-collections/${invoice.id}/settle-remainder`,
            );
            assert.deepEqual(body, { landlordId: user.id });
            commands++;
            return { kind: 'response', httpStatus: 204 };
          },
        },
      },
      {
        provide: QueryBus,
        useValue: {
          execute: async (query: unknown) => {
            assert.ok(query instanceof InvoiceDetailQuery);
            return {
              invoice,
              landlordId: user.id,
              roomId: generateUuid(),
              roomName: '101',
              tenantName: 'Tenant',
              tenantPhone: null,
            };
          },
        },
      },
    ],
  }).compile();
  const app = module.createNestApplication({ logger: false });
  const reflector = new Reflector();
  const verifier = {
    verify: async (token: string) => {
      if (token !== 'test-token') throw new UnauthorizedException();
      return user;
    },
  };
  app.useGlobalGuards(
    new JwtAuthGuard(reflector, verifier as unknown as AccessTokenVerifier),
    new RolesGuard(reflector),
    new ActiveUserGuard(reflector),
  );
  app.useGlobalInterceptors(new ResponseTransformInterceptor(reflector));
  app.useGlobalFilters(new LoggingExceptionFilter());
  try {
    await app.listen(0, '127.0.0.1');
    const url = `${await app.getUrl()}/invoices/${invoice.id}/mark-paid`;
    const headers = { Authorization: 'Bearer test-token' };
    assert.equal((await fetch(url, { method: 'POST' })).status, 401);
    user.role = UserRole.TENANT;
    user.status = UserStatus.LOCKED;
    let response = await fetch(url, { method: 'POST', headers });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'FORBIDDEN'); // Role guard precedes lock guard.
    user.role = UserRole.LANDLORD;
    response = await fetch(url, { method: 'POST', headers });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'ACCOUNT_LOCKED');
    assert.equal(commands, 0);
    user.status = UserStatus.ACTIVE;
    response = await fetch(url, { method: 'POST', headers }); // No body or key.
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.statusCode, 200);
    assert.equal(payload.code, 'INVOICE_MARKED_PAID');
    assert.equal(payload.data.invoiceStatus, 'issued');
    assert.equal(payload.data.paidAt, null);
    assert.equal(payload.data.issuedAt, '2026-11-01T00:00:00.000Z');
    assert.equal(payload.data.totalAmount, '100');
    assert.equal('paidBy' in payload.data, false);
    assert.equal('status' in payload.data, false);
    assert.equal(commands, 1);
    console.log(
      'Mark-paid HTTP: envelope 200, guards 401/403, no body/key, private paidBy',
    );
  } finally {
    await app.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
