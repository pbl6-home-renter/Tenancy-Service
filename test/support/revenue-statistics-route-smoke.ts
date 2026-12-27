import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import axios from 'axios';
import { HttpService } from '@nestjs/axios';
import { Test } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import { CqrsModule } from '@nestjs/cqrs';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DashboardSummaryService } from 'modules/statistics/infrastructure/services/dashboard-summary.service';
import { StatisticsController } from 'modules/statistics/presentation/http/controllers/statistics.controller';
import { RevenueStatisticsGetQueryHandler } from 'modules/statistics/application/queries/revenue-statistics-get/revenue-statistics-get.query.handler';
import { REVENUE_INVOICE_READ } from 'modules/statistics/application/ports/revenue-invoice-read.port';
import { PAYMENT_COLLECTION_TOTALS } from 'modules/statistics/application/ports/payment-collection-totals.port';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { UserStatus } from 'shared/domain/enums/user-status.enum';
import { ServiceTokenGuard } from 'shared/presentation/guards/service-token.guard';
import { JwtAuthGuard } from 'shared/presentation/guards/jwt-auth.guard';
import { RolesGuard } from 'shared/presentation/guards/roles.guard';
import { ActiveUserGuard } from 'shared/presentation/guards/active-user.guard';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { AccessTokenVerifier } from 'shared/infrastructure/security/access-token-verifier.service';
import { ResponseTransformInterceptor } from 'shared/presentation/http/interceptors/response-transform.interceptor';
import { LoggingExceptionFilter } from 'shared/presentation/http/filters/error-handling-exception.filter';
import { AppValidationPipe } from 'shared/presentation/http/pipes/app-validation.pipe';
import { InternalHttpClient } from 'shared/infrastructure/http/internal-http-client.service';
import { PaymentCollectionTotalsService } from 'modules/statistics/infrastructure/services/payment-collection-totals.service';

async function main() {
  const owner = generateUuid(),
    outsider = generateUuid(),
    building = generateUuid(),
    room = generateUuid(),
    invoice = generateUuid();
  let peerMode = 'ok',
    paymentCalls = 0;
  const peer = createServer((request, response) => {
    paymentCalls++;
    assert.equal(request.headers['x-service-token'], 'statistics-test-token');
    const url = new URL(request.url!, 'http://localhost');
    assert.equal(url.pathname, '/internal/payments/invoice-collections');
    if (peerMode === 'timeout') return;
    response.setHeader('Content-Type', 'application/json');
    response.end(
      JSON.stringify({
        statusCode: 200,
        code: 'INVOICE_COLLECTIONS_FETCHED',
        data: {
          items:
            peerMode === 'incomplete'
              ? []
              : url.searchParams
                  .get('invoiceIds')!
                  .split(',')
                  .map((invoiceId) => ({
                    invoiceId,
                    collectedAmount: '1000000',
                    refundedAmount: '0',
                  })),
        },
      }),
    );
  });
  await new Promise<void>((resolve) => peer.listen(0, '127.0.0.1', resolve));
  const collections = new PaymentCollectionTotalsService(
    new InternalHttpClient(
      new HttpService(axios.create({ timeout: 250, proxy: false })),
      {
        peerServices: {
          paymentUrl: `http://127.0.0.1:${(peer.address() as AddressInfo).port}`,
        },
        auth: { serviceToken: 'statistics-test-token' },
      } as ApiConfigService,
    ),
  );
  const module = await Test.createTestingModule({
    imports: [CqrsModule.forRoot()],
    controllers: [StatisticsController],
    providers: [
      RevenueStatisticsGetQueryHandler,
      { provide: DashboardSummaryService, useValue: {} },
      {
        provide: REVENUE_INVOICE_READ,
        useValue: {
          ownsBuilding: async (id: string, actor: string) =>
            id === building && actor === owner,
          findIssued: async (actor: string) =>
            actor !== owner
              ? []
              : [
                  {
                    invoiceId: invoice,
                    invoiceCode: 'INV-202611-TEST',
                    period: '2026-11',
                    totalAmount: '2500000',
                    rentAmount: '2000000.0000',
                    issuedAt: null,
                    dueDate: null,
                    tenantName: null,
                    tenantPhone: null,
                    buildingId: building,
                    buildingName: 'B1',
                    roomId: room,
                    roomName: 'P102',
                  },
                ],
        },
      },
      {
        provide: PAYMENT_COLLECTION_TOTALS,
        useValue: collections,
      },
    ],
  }).compile();
  const app = module.createNestApplication<NestExpressApplication>({
    logger: false,
  });
  const reflector = new Reflector();
  const verifier = {
    verify: async (token: string) => ({
      id:
        token === 'outsider' || token === 'locked-outsider' ? outsider : owner,
      role:
        token === 'tenant' || token === 'locked-tenant'
          ? UserRole.TENANT
          : token === 'admin' || token === 'locked-admin'
            ? UserRole.ADMIN
            : UserRole.LANDLORD,
      status: token.startsWith('locked')
        ? UserStatus.LOCKED
        : UserStatus.ACTIVE,
    }),
  };
  app.useGlobalGuards(
    new ServiceTokenGuard(reflector, {
      auth: { serviceToken: 'statistics-test-token' },
    } as ApiConfigService),
    new JwtAuthGuard(reflector, verifier as unknown as AccessTokenVerifier),
    new RolesGuard(reflector),
    new ActiveUserGuard(reflector),
  );
  app.setGlobalPrefix('api/v1');
  app.set('query parser', 'extended');
  app.useGlobalPipes(new AppValidationPipe());
  app.useGlobalInterceptors(new ResponseTransformInterceptor(reflector));
  app.useGlobalFilters(new LoggingExceptionFilter());
  try {
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api/v1/statistics/revenue`;
    const query = `from=2026-11&to=2026-11&buildingId=${building}`;
    const get = (qs = query, token = 'owner') =>
      fetch(`${base}?${qs}`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal((await fetch(base)).status, 401);
    for (const token of [
      'tenant',
      'admin',
      'locked-tenant',
      'locked-admin',
      'outsider',
      'locked-outsider',
    ])
      assert.equal((await get(query, token)).status, 403, token);
    assert.equal(paymentCalls, 0);
    for (const qs of [
      'from=2026-11',
      'from=2026-13&to=2026-13',
      'from=2026-12&to=2026-11',
      'from=2024-01&to=2026-01',
      'from=2026-11&to=2026-11&debtPeriod=2026-12',
      'buildingId=bad',
      'debtPageSize=101',
      'debtPage=0',
      'debtScope=invalid',
      'debtPage=1.1',
      'debtPageSize=1&debtPageSize=2',
      'landlordId=forged',
    ])
      assert.equal((await get(qs)).status, 422, qs);
    const good = await get();
    assert.equal(good.status, 200);
    const body = await good.json();
    assert.equal(body.code, 'REVENUE_STATISTICS_FETCHED');
    assert.equal(body.data.periods[0].outstandingAmount, '1500000');
    assert.equal(body.data.debts.pagination.totalItems, 1);
    const range = 'from=2026-11&to=2026-12';
    assert.equal(
      (await (await get(range)).json()).data.debts.pagination.totalItems,
      0,
    );
    assert.equal(
      (await (await get(`${range}&debtScope=range`)).json()).data.debts
        .pagination.totalItems,
      1,
    );
    const locked = await get(query, 'locked');
    assert.equal(locked.status, 200);
    assert.deepEqual(await locked.json(), body);
    const other = await get('from=2026-11&to=2026-11', 'outsider');
    assert.equal((await other.json()).data.periods[0].issuedTotal, '0');
    for (const mode of ['incomplete', 'timeout', 'stopped']) {
      peerMode = mode;
      if (mode === 'stopped') {
        peer.closeAllConnections();
        await new Promise<void>((resolve) => peer.close(() => resolve()));
      }
      const fallback = await get();
      const data = (await fallback.json()).data;
      assert.equal(fallback.status, 200, mode);
      assert.equal(data.collectionUnavailable, true, mode);
      assert.equal(data.periods[0].issuedTotal, '2500000');
      assert.equal(data.periods[0].netCollectedAmount, null);
      assert.equal(data.debts, null);
    }
    console.log(
      'Revenue HTTP passed: JWT required, landlord only, ownership, validation, CQRS envelope, Payment fallback 200',
    );
  } finally {
    await app.close();
    peer.closeAllConnections();
    if (peer.listening)
      await new Promise<void>((resolve) => peer.close(() => resolve()));
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
