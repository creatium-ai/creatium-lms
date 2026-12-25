import { strict as assert } from 'node:assert';
import { globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const slashed = (files) => files.map((file) => file.replaceAll('\\', '/')).sort();
const command = JSON.parse(readFileSync('package.json', 'utf8')).scripts['test:scripts'];
const patterns = command
  .split(' ')
  .map((word) => word.replaceAll('"', ''))
  .filter((word) => word.endsWith('.test.mjs'));

// A test file the command does not match passes locally by hand and never runs in CI.
for (const folder of ['scripts', 'docs']) {
  test(`test:scripts runs every test in ${folder}/ and in the folders under it`, () => {
    const all = slashed(globSync(`${folder}/**/*.test.mjs`));
    const run = new Set(slashed(patterns.flatMap((pattern) => globSync(pattern))));
    assert.ok(all.some((file) => file.startsWith(`${folder}/__tests__/`)));
    assert.deepEqual(
      all.filter((file) => !run.has(file)),
      [],
    );
  });
}
