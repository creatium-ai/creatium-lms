import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { test } from 'node:test';

const script = readFileSync('scripts/check-private-names.sh', 'utf8').replaceAll('\r', '');
const checksum = 'aCmE' + 'x'.repeat(82) + '==';
const line = (value, rest = '') => `    resolution: {integrity: sha512-${value}${rest}}\n`;

function check(t, file, text, names = 'acme') {
  const root = mkdtempSync(join(tmpdir(), 'private-names-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [name, body] of [
    ['scripts/check-private-names.sh', script],
    [file, text],
  ]) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), body);
  }
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['-c', 'core.safecrlf=false', 'add', '.'], { cwd: root });
  const env = { ...process.env, PRIVATE_NAMES: names, CI: 'true' };
  return spawnSync('bash', ['scripts/check-private-names.sh'], {
    cwd: root,
    env,
    encoding: 'utf8',
  });
}

test('letters inside a lockfile checksum are not a name', (t) => {
  assert.equal(check(t, 'pnpm-lock.yaml', line(checksum)).status, 0);
  assert.equal(check(t, 'apps/one/pnpm-lock.yaml', line(checksum)).status, 0);
});

test('a name anywhere else still fails, also in a lockfile', (t) => {
  for (const [file, text] of [
    ['pnpm-lock.yaml', "  '@acme/font@1.0.0':\n"],
    ['pnpm-lock.yaml', line(checksum, ', tarball: https://npm.acme.test/font.tgz')],
    ['pnpm-lock.yaml', line('acme')],
    ['pnpm-lock.yaml', `# ${line(checksum).trim()}\n`],
    ['docs/notes.md', line(checksum)],
    ['docs/notes.md', 'Made for ACME.\n'],
  ]) {
    const { status, stdout } = check(t, file, text);
    assert.equal(status, 1, file + ' ' + text);
    assert.match(stdout, /acme/i);
  }
});

test('one name in a file does not hide behind a checksum in another line', (t) => {
  const { status, stdout } = check(t, 'pnpm-lock.yaml', line(checksum) + '  acme: 1.0.0\n');
  assert.equal(status, 1);
  assert.equal(stdout.trim(), 'pnpm-lock.yaml:2:  acme: 1.0.0');
});

test('a clean repo passes, and an empty list fails in CI', (t) => {
  assert.equal(check(t, 'docs/notes.md', 'Hello.\n').status, 0);
  assert.equal(check(t, 'docs/notes.md', 'Hello.\n', '').status, 1);
});
