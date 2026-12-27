import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { fullSuite, modeFor, requiredTest } from './ci-test-plan.mjs';

const job = process.argv[2];
if (!/^test[1-4]$/.test(job)) throw new Error('Expected test1 to test4');
const shard = job.at(-1);
const { TURBO_SCM_BASE: base, TURBO_SCM_HEAD: head } = process.env;
const read = (cmd, ...args) =>
  execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const run = (...args) =>
  execFileSync('pnpm', ['turbo', 'run', 'test', ...args], { stdio: 'inherit' });
const diff = base
  ? read('git', 'diff', '--name-only', '-z', '--no-renames', base + '...' + head)
      .split('\0')
      .filter(Boolean)
  : null;
const full = fullSuite(diff);
const affected = full
  ? []
  : JSON.parse(read('pnpm', 'turbo', 'run', 'test', '--affected', '--dry=json')).tasks.map(
      (task) => task.package,
    );
const large = ['apps/api', 'apps/web', 'packages/db'];
const packages = large.map((dir) => JSON.parse(readFileSync(dir + '/package.json', 'utf8')).name);

// Small packages include non-Vitest commands. Run their original scripts once.
if (shard === '1') run(...packages.map((name) => '--filter=!' + name), '--concurrency=2');
for (const [index, dir] of large.entries()) {
  const name = packages[index];
  const mode = modeFor(dir, diff, affected.includes(name));
  const test = (...flags) => run('--filter=' + name, '--', '--shard=' + shard + '/4', ...flags);
  process.stdout.write(name + ': ' + mode + ', shard ' + shard + '/4\n');
  if (mode === 'all') {
    test();
    continue;
  }
  const required = read('git', 'ls-files', '-z', '--', dir)
    .split('\0')
    .filter((file) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(file))
    .filter((file) => requiredTest(file, readFileSync(file, 'utf8')))
    .map((file) => file.slice(dir.length + 1));
  if (!required.length) throw new Error('No boundary tests found in ' + dir);
  test(...required);
  if (mode === 'changed') test('--changed=' + base, '--passWithNoTests');
}
