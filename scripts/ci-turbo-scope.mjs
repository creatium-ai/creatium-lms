// Writes two GitHub step outputs, see turbo-scope.mjs: `turbo-args` is `--affected` or empty, and
// `browser-smoke` is `true` or `false`.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { browserSmoke, turboScope } from './turbo-scope.mjs';

const TURBO = resolve(import.meta.dirname, '../node_modules/.bin/turbo');
const { TURBO_SCM_BASE: base, TURBO_SCM_HEAD: head = 'HEAD', GITHUB_OUTPUT } = process.env;

function changedFiles() {
  if (!base) {
    return null;
  }
  // --no-renames: a file moved out of a place changes that place too.
  const diff = execFileSync('git', ['diff', '--name-only', '--no-renames', `${base}...${head}`], {
    encoding: 'utf8',
  });
  return diff.split('\n').filter(Boolean);
}

/** The packages turbo lists, or null when it cannot. `--affected` reads TURBO_SCM_BASE and HEAD. */
function turboPackages(...flags) {
  try {
    const list = execFileSync(TURBO, ['ls', ...flags, '--output=json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    return JSON.parse(list).packages.items;
  } catch (error) {
    process.stdout.write(`turbo could not list the packages: ${error.message}\n`);
    return null;
  }
}

const files = changedFiles();
const scope = turboScope(files);
const smoke = browserSmoke({
  changedFiles: files,
  packages: files && turboPackages(),
  affected: files && turboPackages('--affected'),
});
process.stdout.write(`${scope.reason}\n${smoke.reason}\n`);
if (GITHUB_OUTPUT) {
  appendFileSync(GITHUB_OUTPUT, `turbo-args=${scope.args}\nbrowser-smoke=${smoke.run}\n`);
}
