import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import test from 'node:test';
import { URL } from 'node:url';

const file = new URL('../../../.github/workflows/mobile-google-play.yml', import.meta.url);
const workflow = readFileSync(file, 'utf8').replaceAll('\r', '');
const steps = workflow.split('\n      - ');
const index = (part) => steps.findIndex((step) => step.includes(part));

test('only the signed bundle is saved for seven days before the draft upload', () => {
  const sign = index('jarsigner -verify');
  const save = index('actions/upload-artifact@');
  assert.ok(sign > 0 && sign < save && save < index('node store/google-play.mjs'));
  assert.doesNotMatch(steps[sign] + steps[save], /continue-on-error:|if:/);
  const bundle = 'android/app/build/outputs/bundle/release/app-release.aab';
  assert.ok(workflow.includes(`APP_BUNDLE: ${bundle}\n`));
  assert.equal(steps[save].match(/path: (.*)/)?.[1], `apps/mobile/${bundle}`);
  assert.match(steps[save], /retention-days: 7$/m);
  assert.match(steps[save], /if-no-files-found: error$/m);
});

test('the Mobile app checks the LMS address before Android prebuild', () => {
  const command = 'node --experimental-strip-types store/check-address.mjs';
  const check = index(command);
  assert.ok(check > 0 && check < index('expo prebuild') && check < index('gradlew'));
  assert.match(steps[check], /working-directory: apps\/mobile$/m);
  const run = (address) =>
    spawnSync(process.execPath, command.split(' ').slice(1), {
      cwd: new URL('../', import.meta.url),
      env: { ...process.env, LMS_URL: address },
      encoding: 'utf8',
    });
  const home = 'https://learn.example.org/team';
  assert.equal(run(home).status, 0);
  const rejected = run(home + '/learner');
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /LMS_URL/);
});
