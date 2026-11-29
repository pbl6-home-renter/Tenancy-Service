import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

it('enforces existing guards and serializes the mark-paid detail envelope without a body or key', () => {
  const output = execFileSync(
    process.execPath,
    [
      '--require',
      'ts-node/register/transpile-only',
      '--require',
      'tsconfig-paths/register',
      resolve('test/support/invoice-mark-paid-route-smoke.ts'),
    ],
    { encoding: 'utf8', timeout: 30000 },
  );
  expect(output).toContain(
    'Mark-paid HTTP: envelope 200, guards 401/403, no body/key, private paidBy',
  );
}, 35000);
