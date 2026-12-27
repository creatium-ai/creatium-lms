import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { modeFor, requiredTest } from '../ci-test-plan.mjs';

test('source guards still run when a new route has no importers', () => {
  const route = 'apps/web/app/learner-api/me/x/route.ts';
  const guard = 'apps/web/app/learner-api/__tests__/routes.test.ts';
  assert.equal(modeFor('apps/web', [route], true), 'changed');
  assert.ok(requiredTest(guard, readFileSync(guard, 'utf8')));
  for (const reader of ['readFileSync', 'readdirSync', 'import.meta.glob', 'readFile', 'readdir']) {
    assert.ok(requiredTest('guard.test.ts', reader), reader);
  }
});

test('main and changes outside the static import graph force full suites', () => {
  assert.equal(modeFor('apps/web', null, false), 'all');
  for (const path of [
    'packages/db/src/schema.ts',
    'packages/contracts/src/index.ts',
    'apps/api/src/__tests__/helpers.ts',
    'pnpm-lock.yaml',
    '.github/workflows/ci.yml',
    'scripts/ci-tests.mjs',
  ]) {
    assert.equal(modeFor('apps/web', [path], false), 'all', path);
  }
});
test('limit direct edits, cover downstream consumers, preserve boundary checks', () => {
  const files = ['packages/db/src/read.ts'];
  assert.equal(modeFor('packages/db', files, true), 'changed');
  assert.equal(modeFor('apps/api', files, true), 'all');
  assert.equal(modeFor('apps/api', ['README.md'], false), 'required');
  for (const label of ['sign-in', 'permissions', 'another company', 'cross-org', '403']) {
    assert.ok(requiredTest(label, '') && requiredTest('route.test.ts', label));
  }
});
