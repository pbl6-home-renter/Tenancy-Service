import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

it('enforces service authentication, validation and snapshot authorization through real HTTP and CQRS dispatch', () => {
  const output = execFileSync(
    process.execPath,
    [
      '--require',
      'ts-node/register/transpile-only',
      '--require',
      'tsconfig-paths/register',
      resolve('test/support/invoice-payment-context-route-smoke.ts'),
    ],
    { encoding: 'utf8', timeout: 30000 },
  );
  expect(output).toContain(
    'Invoice context HTTP: service token 401/200, DTO 422/path 400, hidden 404, success envelope, no JWT or mutations, real CQRS dispatch',
  );
}, 35000);
