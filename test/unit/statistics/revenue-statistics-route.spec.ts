import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

it('checks revenue HTTP authorization, validation, dispatch and unavailable collections', () => {
  const output = execFileSync(
    process.execPath,
    [
      '--require',
      'ts-node/register/transpile-only',
      '--require',
      'tsconfig-paths/register',
      resolve('test/support/revenue-statistics-route-smoke.ts'),
    ],
    { encoding: 'utf8', timeout: 40000 },
  );
  expect(output).toContain('Revenue HTTP passed:');
}, 45000);
