import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { matches, planSuites, SUITES } from '../plan-suites.mjs';
import { readWorkflow } from './workflows.mjs';

const chosen = (...files) =>
  Object.entries(planSuites(files))
    .filter(([, on]) => on === true)
    .map(([suite]) => suite);

test('a change to the docs needs no slow suite', () => {
  assert.deepEqual(chosen('README.md', 'docs/deploy.md', 'docs/pictures/a b.png'), []);
});

test('a change to a page needs the install only', () => {
  assert.deepEqual(chosen('apps/web/app/learner/page.tsx', 'docs/deploy.md'), ['smoke']);
});

test('one file is enough, wherever it is in the list', () => {
  assert.deepEqual(chosen('README.md', 'deploy/helm/open-lms/values.yaml'), ['smoke', 'helm']);
});

test('a change to the realm needs every sign-in suite and the upgrade', () => {
  assert.deepEqual(chosen('deploy/keycloak/lms-realm.json').sort(), Object.keys(SUITES).sort());
});

test('a change to the gate needs everything', () => {
  for (const file of ['.github/workflows/pr-gate.yml', 'scripts/plan-suites.mjs']) {
    assert.deepEqual(chosen(file), Object.keys(SUITES));
  }
});

test('paths match as they do in a trigger on GitHub', () => {
  assert.ok(matches('apps/web/app/.well-known/lti/route.ts', ['apps/**']));
  assert.ok(matches('deploy/compose/.env.test', ['docs/**', 'deploy/compose/**']));
  assert.ok(matches('apps/api/src/start.ts', ['apps/api/src/**/start.ts']));
  assert.ok(matches('apps/api/src/a/b/start.ts', ['apps/api/src/**/start.ts']));
  assert.ok(!matches('apps/api/src/restart.ts', ['apps/api/src/**/start.ts']));
  assert.ok(!matches('scripts/upgrade/a/b.sh', ['scripts/upgrade*']));
  assert.ok(!matches('x/apps/web/page.tsx', ['apps/**']));
  assert.ok(!matches('xenv.example', ['.env.example']));
});

test('every path in the lists still names a file', () => {
  const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n');
  for (const [suite, globs] of Object.entries(SUITES)) {
    for (const glob of globs) {
      assert.ok(
        files.some((file) => matches(file, [glob])),
        `${suite}: nothing matches ${glob}`,
      );
    }
    assert.ok(globs.includes(`.github/workflows/${suite}.yml`), suite);
  }
});

test('an empty list stops the gate, and a file name never reaches the log', () => {
  const plan = (input) =>
    spawnSync(process.execPath, ['scripts/plan-suites.mjs'], { input, encoding: 'utf8', env: {} });
  assert.notEqual(plan('').status, 0);
  const { status, stdout } = plan('::error::x\0docs/a\n::set-output name=smoke::true\0');
  assert.equal(status, 0);
  assert.match(stdout, /^(?:[a-z-]+=(?:true|false)\n)+$/);
});

// Goes away together with the triggers.
test('the gate runs a suite for every path that starts it on a pull request today', () => {
  for (const [suite, globs] of Object.entries(SUITES)) {
    const list = readWorkflow(suite).match(/^ {4}paths:\n((?: {6}.*\n)+)/m)[1];
    const paths = [...list.matchAll(/^ {6}- '(.*)'$/gm)].map(([, path]) => path);
    assert.ok(paths.length > 0, suite);
    assert.deepEqual(
      paths.filter((path) => !globs.includes(path)),
      [],
      suite,
    );
  }
});
