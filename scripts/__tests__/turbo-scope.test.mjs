import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { test } from 'node:test';
import { browserSmoke, turboScope } from '../turbo-scope.mjs';

const AFFECTED = '--affected';
const EVERYTHING = '';

const argsFor = (changedFiles) => turboScope(changedFiles).args;

test('without a PR base (a push to main) every package runs', () =>
  assert.equal(argsFor(null), EVERYTHING));

test('package-only changes run the affected packages', () =>
  assert.equal(argsFor(['apps/api/src/app.ts', 'packages/contracts/src/index.ts']), AFFECTED));

test('docs-only changes run the affected packages (none)', () =>
  assert.equal(argsFor(['README.md', 'docs/adr/0001.md']), AFFECTED));

const SHARED_ROOT_FILES = [
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'tsconfig.json',
  'tsconfig.base.json',
  'eslint.config.mjs',
  '.nvmrc',
  '.github/workflows/ci.yml',
  'scripts/turbo-scope.mjs',
  'scripts/ci-turbo-scope.mjs',
];

for (const file of SHARED_ROOT_FILES) {
  test(`a change to ${file} runs every package`, () =>
    assert.equal(argsFor(['apps/api/src/app.ts', file]), EVERYTHING));
}

// turbo already widens these to their dependents, or to every package for turbo.json.
const LEFT_TO_TURBO = [
  'apps/web/package.json',
  'apps/api/tsconfig.json',
  'packages/config/eslint/size.mjs',
  'turbo.json',
  '.github/workflows/browser-tests.yml',
];

for (const file of LEFT_TO_TURBO) {
  test(`a change to ${file} is left to --affected`, () => assert.equal(argsFor([file]), AFFECTED));
}

test('the reason names the shared file that forced a full run', () =>
  assert.match(turboScope(['pnpm-lock.yaml']).reason, /pnpm-lock\.yaml/));

const WORKSPACE = [
  { name: '@open-lms/api', path: 'apps/api' },
  { name: '@open-lms/web', path: 'apps/web' },
  { name: '@open-lms/e2e', path: 'e2e' },
  { name: '@open-lms/ui', path: 'packages/ui' },
];

const smokeRuns = ({ changedFiles, affected = [], packages = WORKSPACE }) =>
  browserSmoke({
    changedFiles,
    packages,
    affected: affected && WORKSPACE.filter(({ name }) => affected.includes(name)),
  }).run;

test('browser smoke tests run on main', () =>
  assert.equal(smokeRuns({ changedFiles: null }), true));

for (const [what, unknown] of [
  ['no changed files', { changedFiles: [] }],
  ['no list of affected packages', { changedFiles: ['docs/a.md'], affected: null }],
  ['no list of packages', { changedFiles: ['docs/a.md'], packages: null }],
  ['no web package', { changedFiles: ['docs/a.md'], packages: WORKSPACE.slice(2) }],
]) {
  test(`browser smoke tests run when there is ${what}`, () =>
    assert.equal(smokeRuns(unknown), true));
}

for (const name of ['@open-lms/web', '@open-lms/e2e']) {
  test(`browser smoke tests run when ${name} is affected`, () =>
    assert.equal(smokeRuns({ changedFiles: ['packages/ui/src/a.ts'], affected: [name] }), true));
}

for (const file of [
  ...SHARED_ROOT_FILES,
  'turbo.json',
  '.npmrc',
  'packages/tsconfig.json',
  'deploy/keycloak/themes/open-lms/login/resources/css/open-lms.css',
]) {
  test(`browser smoke tests run after a change to ${file}`, () =>
    assert.equal(smokeRuns({ changedFiles: ['docs/a.md', file] }), true));
}

for (const file of ['apps/web/app/page.tsx', 'e2e/specs/a.spec.ts', 'packages/ui/src/a.ts']) {
  test(`browser smoke tests run when turbo leaves out the package of ${file}`, () =>
    assert.equal(smokeRuns({ changedFiles: [file], affected: ['@open-lms/api'] }), true));
}

test('browser smoke tests are skipped when the PR changes nothing they load', () => {
  const changedFiles = [
    'apps/api/src/app.ts',
    'deploy/helm/open-lms/values.yaml',
    'docs/deploy.md',
    'scripts/backup.sh',
    '.github/workflows/backup.yml',
    '.env.example',
    'README.md',
    'render.yaml',
  ];
  assert.equal(smokeRuns({ changedFiles, affected: ['@open-lms/api'] }), false);
});

/** What the CI step writes for a PR that changes `path`, in a small workspace with real turbo. */
function ciOutputs(t, path) {
  const dir = mkdtempSync(join(tmpdir(), 'turbo-scope-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const write = (file, text) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  };
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args], {
      cwd: dir,
      encoding: 'utf8',
    }).trim();
  const commit = () => {
    git('add', '.');
    git('commit', '-q', '--no-gpg-sign', '-m', 'a commit');
  };
  const { packageManager } = JSON.parse(readFileSync('package.json', 'utf8'));
  write('package.json', JSON.stringify({ name: 'lms', private: true, packageManager }));
  write('pnpm-workspace.yaml', 'packages: [apps/*, packages/*, e2e]\n');
  write('turbo.json', '{ "tasks": { "build": {} } }');
  for (const { name, path: at } of WORKSPACE) {
    const dependencies = name === '@open-lms/web' ? { '@open-lms/ui': 'workspace:*' } : {};
    write(`${at}/package.json`, JSON.stringify({ name, version: '0.0.0', dependencies }));
  }
  git('init', '-q');
  commit();
  const base = git('rev-parse', 'HEAD');
  write(path, 'changed');
  commit();
  write('output', '');
  execFileSync(process.execPath, [resolve('scripts/ci-turbo-scope.mjs')], {
    cwd: dir,
    stdio: 'ignore',
    env: {
      ...process.env,
      TURBO_SCM_BASE: base,
      TURBO_SCM_HEAD: 'HEAD',
      GITHUB_OUTPUT: join(dir, 'output'),
    },
  });
  return readFileSync(join(dir, 'output'), 'utf8');
}

for (const [path, smoke] of [
  ['packages/ui/src/button.ts', true],
  ['e2e/specs/a.spec.ts', true],
  ['apps/api/src/app.ts', false],
  ['docs/deploy.md', false],
]) {
  test(`the CI step ${smoke ? 'runs' : 'skips'} the browser smoke tests for ${path}`, (t) =>
    assert.equal(ciOutputs(t, path), `turbo-args=--affected\nbrowser-smoke=${smoke}\n`));
}
