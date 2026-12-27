import assert from 'node:assert/strict';
import { test } from 'node:test';
import { modeFor, requiredTest } from '../ci-test-plan.mjs';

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
