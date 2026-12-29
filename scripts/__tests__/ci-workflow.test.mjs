import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const workflow = readFileSync('.github/workflows/ci.yml', 'utf8').replaceAll('\r', '');
const [head, ...steps] = workflow.split(/^ {6}- /m);
const position = (text) => steps.findIndex((step) => step.includes(text));

// release.yml reads the runs of ci.yml, and a required check is found by its job's name.
test('CI gates check on all seven successful jobs, even after a failure or cancellation', () => {
  assert.match(workflow, /^name: CI$/m);
  const jobs = ['quick', 'lint', 'build', 'test1', 'test2', 'test3', 'test4'];
  assert.deepEqual(
    workflow.split('\njobs:\n')[1].match(/^ {2}[\w-]+:$/gm),
    [...jobs, 'check'].map((name) => '  ' + name + ':'),
  );
  assert.ok(workflow.includes('check:\n    if: always()\n    needs: [' + jobs.join(', ') + ']'));
  assert.ok(workflow.includes('length == 7 and all(.[]; .result == "success")'));
  assert.equal(workflow.match(/steps: \*tests/g)?.length, 3);
  assert.equal(workflow.match(/services: \*services/g)?.length, 3);
});

test('every check runs, with locked installation in every lane', () => {
  assert.match(
    readFileSync('.github/actions/ci-setup/action.yml', 'utf8'),
    /pnpm install --frozen-lockfile/,
  );
  assert.equal(workflow.match(/uses: .\/\.github\/actions\/ci-setup/g)?.length, 4);
  const checks = [
    'gitleaks/gitleaks:v',
    'bash scripts/check-private-names.sh',
    'node scripts/check-licenses.mjs',
    'pnpm format:check',
    'pnpm typecheck',
    'pnpm test:scripts',
    'pnpm lint',
    'pnpm build',
    'check:smoke-cap',
    'run: node scripts/ci-tests.mjs',
  ];
  const places = checks.map(position);
  assert.ok(!places.includes(-1), `missing: ${checks.filter((_, i) => places[i] === -1)}`);
  assert.deepEqual(
    places,
    places.toSorted((a, b) => a - b),
  );
});

test('only the browser smoke tests may be skipped', () => {
  const skipped = steps.filter((step) => /^ *(- )?if: (?!failure\(\)|always\(\))/m.test(step));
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

test('the SAML broker builds the token verifier dependencies before signing in', () => {
  const saml = readFileSync('.github/workflows/saml.yml', 'utf8').split(/^ {6}- /m);
  const broker = saml.findIndex((step) => step.includes('saml-broker-test.py'));
  for (const dependency of ['contracts', 'connectors']) {
    const build = saml.findIndex(
      (step) =>
        step.startsWith('run: pnpm ') &&
        step.includes(`--filter @open-lms/${dependency}`) &&
        / build\s*$/.test(step),
    );
    assert.ok(build > 0 && build < broker, `Build ${dependency} before the broker test`);
  }
});
