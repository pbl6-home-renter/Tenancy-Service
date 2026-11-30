import 'reflect-metadata';
import assert from 'node:assert/strict';
import { RequestMethod } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Reflector } from '@nestjs/core';
import { CqrsModule } from '@nestjs/cqrs';
import { InvoicePaymentInternalController } from 'modules/invoice/presentation/http/controllers/invoice-payment-internal.controller';
import { InvoicePaymentContextQueryHandler } from 'modules/invoice/application/queries/invoice-payment-context/invoice-payment-context.query.handler';
import { INVOICE_DI_TOKEN } from 'modules/invoice/invoice.di-token';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceStatus } from 'modules/invoice/domain/enums/invoice-status.enum';
import { ServiceTokenGuard } from 'shared/presentation/guards/service-token.guard';
import { JwtAuthGuard } from 'shared/presentation/guards/jwt-auth.guard';
import { RolesGuard } from 'shared/presentation/guards/roles.guard';
import { ActiveUserGuard } from 'shared/presentation/guards/active-user.guard';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { AccessTokenVerifier } from 'shared/infrastructure/security/access-token-verifier.service';
import { ResponseTransformInterceptor } from 'shared/presentation/http/interceptors/response-transform.interceptor';
import { LoggingExceptionFilter } from 'shared/presentation/http/filters/error-handling-exception.filter';
import { AppValidationPipe } from 'shared/presentation/http/pipes/app-validation.pipe';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

async function main() {
  const landlordId = generateUuid(),
    tenantId = generateUuid(),
    outsiderId = generateUuid(),
    invoiceId = generateUuid();
  let queries = 0;
  const record = {
    invoiceId,
    landlordId,
    totalAmount: '9007199254740993',
    invoiceStatus: InvoiceStatus.ISSUED,
    issuedTenantIds: [tenantId],
  };
  const module = await Test.createTestingModule({
    imports: [CqrsModule.forRoot()],
    controllers: [InvoicePaymentInternalController],
    providers: [
      InvoicePaymentContextQueryHandler,
      {
        provide: INVOICE_DI_TOKEN.PAYMENT_CONTEXT,
        useValue: {
          findById: async (id: Uuid) => {
            queries++;
            return id === invoiceId ? record : null;
          },
        },
      },
    ],
  }).compile();
  const app = module.createNestApplication<NestExpressApplication>({
    logger: false,
  });
  const reflector = new Reflector();
  const verifier = {
    verify: async () => {
      throw new Error('Internal route must not request JWT verification');
    },
  };
  app.useGlobalGuards(
    new ServiceTokenGuard(reflector, {
      auth: { serviceToken: 'invoice-context-test-token' },
    } as ApiConfigService),
    new JwtAuthGuard(reflector, verifier as unknown as AccessTokenVerifier),
    new RolesGuard(reflector),
    new ActiveUserGuard(reflector),
  );
  app.set('query parser', 'extended');
  app.setGlobalPrefix('api/v1', {
    exclude: [{ path: 'internal/(.*)', method: RequestMethod.ALL }],
  });
  app.useGlobalPipes(new AppValidationPipe());
  app.useGlobalInterceptors(new ResponseTransformInterceptor(reflector));
  app.useGlobalFilters(new LoggingExceptionFilter());
  try {
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/internal/payment/invoices`;
    const path = `${base}/${invoiceId}`;
    const headers = { 'x-service-token': 'invoice-context-test-token' };
    const url = `${path}?actorId=${landlordId}&action=read`;
    for (const auth of [{}, { 'x-service-token': 'wrong-token' }] as Record<
      string,
      string
    >[]) {
      const response = await fetch(url, { headers: auth });
      assert.equal(response.status, 401);
      assert.deepEqual(await response.json(), {
        statusCode: 401,
        code: 'UNAUTHORIZED',
      });
    }
    assert.equal(queries, 0);
    for (const query of [
      '',
      `actorId=${landlordId}`,
      'action=read',
      'actorId=bad&action=read',
      `actorId=${landlordId}&action=invalid`,
      `actorId=${landlordId}&action=`,
      `actorId=${landlordId}&actorId=${tenantId}&action=read`,
      `actorId=${landlordId}&action=read&action=write`,
      `actorId=${landlordId}&action=read&landlordId=${outsiderId}`,
    ]) {
      const response = await fetch(`${path}?${query}`, { headers });
      assert.equal(response.status, 422, query);
    }
    assert.equal(
      (
        await fetch(`${base}/invalid?actorId=${landlordId}&action=read`, {
          headers,
        })
      ).status,
      400,
    );
    assert.equal(queries, 0, 'Validation must precede application query');
    for (const [actor, action] of [
      [outsiderId, 'read'],
      [outsiderId, 'create_qr'],
      [outsiderId, 'write'],
      [tenantId, 'write'],
    ]) {
      const response = await fetch(
        `${path}?actorId=${actor}&action=${action}`,
        { headers },
      );
      assert.equal(response.status, 404);
      assert.deepEqual(await response.json(), {
        statusCode: 404,
        code: 'INVOICE_NOT_FOUND',
      });
    }
    const missing = await fetch(
      `${base}/${generateUuid()}?actorId=${landlordId}&action=read`,
      { headers },
    );
    assert.deepEqual(await missing.json(), {
      statusCode: 404,
      code: 'INVOICE_NOT_FOUND',
    });
    for (const action of ['read', 'create_qr', 'write']) {
      const response = await fetch(
        `${path}?actorId=${landlordId}&action=${action}`,
        { headers },
      );
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        statusCode: 200,
        code: 'SUCCESS',
        data: {
          invoiceId,
          landlordId,
          totalAmount: '9007199254740993',
          invoiceStatus: 'issued',
          tenantIds: [tenantId],
          tenantSnapshotAvailable: true,
        },
      });
    }
    for (const action of ['read', 'create_qr'])
      assert.equal(
        (
          await fetch(`${path}?actorId=${tenantId}&action=${action}`, {
            headers,
          })
        ).status,
        200,
      );
    assert.equal(
      record.invoiceStatus,
      'issued',
      'write context lookup cannot mutate invoice',
    );
    console.log(
      'Invoice context HTTP: service token 401/200, DTO 422/path 400, hidden 404, success envelope, no JWT or mutations, real CQRS dispatch',
    );
  } finally {
    await app.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
