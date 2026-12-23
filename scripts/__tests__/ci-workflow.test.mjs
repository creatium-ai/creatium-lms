import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
const [head, ...steps] = workflow.split(/^ {6}- /m);
const position = (text) => steps.findIndex((step) => step.includes(text));

// release.yml reads the runs of ci.yml, and a required check is found by its job's name.
test('CI is one job named check', () => {
  assert.match(workflow, /^name: CI$/m);
  assert.deepEqual(workflow.split('\njobs:\n')[1].match(/^ {2}[\w-]+:$/gm), ['  check:']);
});

test('every check runs, the quick ones first and the longest one last', () => {
  const checks = [
    'gitleaks/gitleaks:v',
    'bash scripts/check-private-names.sh',
    'pnpm install --frozen-lockfile',
    'node scripts/check-licenses.mjs',
    'pnpm format:check',
    'pnpm lint',
    'pnpm typecheck',
    'pnpm test:scripts',
    'pnpm build',
    'check:smoke-cap',
    'run: pnpm test $',
  ];
  const places = checks.map(position);
  assert.ok(!places.includes(-1), `missing: ${checks.filter((_, i) => places[i] === -1)}`);
  assert.deepEqual(
    places,
    places.toSorted((a, b) => a - b),
  );
});

test('only the browser smoke tests may be skipped', () => {
  const skipped = steps.filter((step) => /^ *(- )?if: (?!failure\(\))/m.test(step));
  assert.equal(skipped.length, 1);
  assert.match(skipped[0], /if: steps\.scope\.outputs\.browser-smoke != 'false'\n/);
  assert.match(skipped[0], /pnpm --filter @open-lms\/e2e test:e2e:smoke\n/);
});

test('only the private-name check sees the list of names', () => {
  assert.doesNotMatch(head, /secrets\./);
  assert.deepEqual(
    steps.filter((step) => step.includes('secrets.')),
    [steps[position('check-private-names.sh')]],
  );
});
