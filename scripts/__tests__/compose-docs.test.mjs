// The guides never start the web app or the API in a way that replaces an installed version with a
// build of the code beside it.
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { test } from 'node:test';

const GUIDES = 'apps/web/app/_site/docs/guides';
// A checkout on Windows can have CRLF at the ends of lines.
const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const files = [
  'README.md',
  ...['docs', GUIDES].flatMap((dir) =>
    readdirSync(dir)
      .filter((name) => name.endsWith('.md'))
      .map((name) => `${dir}/${name}`),
  ),
];

/** Every command of a guide, with the lines a backslash goes on to as one. */
const commands = (text) =>
  [...text.matchAll(/^ *```(?:bash|sh)\n([\s\S]*?)^ *```/gm)].flatMap(([, block]) =>
    block.replace(/\\\n\s*/g, ' ').split('\n'),
  );

/** Whether a command can make a container of the web app or the API. */
function makesTheApps(command) {
  const rest = /docker-compose\.yml.* (?:up|run) (.*)$/.exec(command)?.[1];
  if (rest === undefined) {
    return false;
  }
  const others = rest.includes('--no-deps') && !/ (api|web)\b/.test(` ${rest}`);
  return !others;
}

test('no guide starts the apps from the plain Compose file, unless it builds them on purpose', () => {
  const wrong = files.flatMap((file) =>
    commands(read(file))
      .filter((command) => makesTheApps(command) && !/--build|images\.yml/.test(command))
      .map((command) => `${file}: ${command.trim()}`),
  );
  assert.deepEqual(wrong, []);
});

/** Runs the lines of a guide in an install, and gives back what they asked of Docker. */
function runLines(file, title, { env = {}, has = [] }) {
  const section = read(file).split(`\n## ${title}\n`)[1];
  assert.ok(section, `"${title}" in ${file}`);
  const lines = /```bash\n([\s\S]*?)```/.exec(section)[1];
  const dir = mkdtempSync(path.join(tmpdir(), 'compose-docs-'));
  writeFileSync(path.join(dir, 'docker'), '#!/bin/bash\necho "$*"\n');
  chmodSync(path.join(dir, 'docker'), 0o755);
  for (const name of has) {
    writeFileSync(path.join(dir, name), '');
  }
  const r = spawnSync('bash', ['-euc', `PATH="$PWD:$PATH"\n${lines}`], {
    cwd: dir,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, ...env },
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

const BASE = 'compose -f deploy/compose/docker-compose.yml';
const IMAGES = '-f deploy/compose/images.yml';

for (const [file, title] of [
  ['docs/upgrade.md', 'Restart with new settings'],
  [`${GUIDES}/settings.md`, 'After a change'],
]) {
  test(`${file} restarts the version that is installed`, () => {
    const built = runLines(file, title, {});
    assert.match(built, /^compose .* up -d --wait/);
    assert.ok(built.startsWith(`${BASE} --env-file .env up `), built);
    const installed = runLines(file, title, { has: ['.env.installed'] });
    assert.ok(
      installed.startsWith(`${BASE} --env-file .env ${IMAGES} --env-file .env.installed up `),
      installed,
    );
  });
}

test('docs/upgrade.md restarts an install whose settings are in another file', () => {
  const asked = runLines('docs/upgrade.md', 'Restart with new settings', {
    env: { COMPOSE_ENV_FILE: 'lms.env' },
    has: ['lms.env.installed', '.env.installed'],
  });
  assert.ok(asked.includes('--env-file lms.env -f'), asked);
  assert.ok(asked.includes('--env-file lms.env.installed up '), asked);
});
