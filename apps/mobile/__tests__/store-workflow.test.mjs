import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { URL } from 'node:url';

const file = new URL('../../../.github/workflows/mobile-google-play.yml', import.meta.url);
const encoding = 'utf8';
const workflow = readFileSync(file, encoding).replaceAll('\r', '');
const steps = workflow.split('\n      - ');
const index = (part) => steps.findIndex((step) => step.includes(part));

const script = (step) => step.split('run: |\n')[1].split('\n        working-directory:')[0];

test('prebuild accepts a higher build number and rejects values outside the Play range', () => {
  const step = steps[index('expo prebuild')];
  assert.ok(workflow.includes('\n      build_number:\n'));
  assert.ok(step.includes('APP_BUILD: ${{ inputs.build_number }}'));
  const run = (APP_BUILD) =>
    spawnSync('bash', ['-e'], {
      input: 'date() { echo 1767231600; }\npnpm() { printenv APP_BUILD; }\n' + script(step),
      env: { ...process.env, APP_BUILD },
      encoding,
    });
  assert.equal(run('').stdout.trim(), '100');
  for (const code of ['1', '29700002', '2100000000']) {
    assert.equal(run(code).stdout.trim(), code);
  }
  for (const bad of ['0', '-1', '1.5', '1e6', '2100000001', '18446744073709551617']) {
    const result = run(bad);
    assert.equal(result.status, 1, bad);
    assert.match(result.stdout, /build number/i);
  }
});

test('only the signed bundle is saved for seven days before the draft upload', (t) => {
  const sign = index('jarsigner -verify');
  const save = index('actions/upload-artifact@');
  assert.ok(sign > 0 && sign < save && save < index('node store/google-play.mjs'));
  assert.doesNotMatch(steps[sign] + steps[save], /continue-on-error:|if:/);
  const bundle = 'android/app/build/outputs/bundle/release/app-release.aab';
  assert.ok(workflow.includes(`APP_BUNDLE: ${bundle}\n`));
  assert.equal(steps[save].match(/path: (.*)/)?.[1], `apps/mobile/${bundle}`);
  assert.match(steps[save], /retention-days: 7$/m);
  assert.match(steps[save], /if-no-files-found: error$/m);

  const cwd = mkdtempSync(join(tmpdir(), 'store-sign-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const result = spawnSync('bash', ['-e'], {
    cwd,
    encoding,
    input: `
      export APP_BUNDLE="${bundle}" RUNNER_TEMP=. UPLOAD_KEY_PASSWORD=testpass
      mkdir -p "$(dirname "$APP_BUNDLE")"
      echo test > classes.dex
      jar --create --file "$APP_BUNDLE" --no-manifest classes.dex
      keytool -genkeypair -keystore debug.p12 -storepass:env UPLOAD_KEY_PASSWORD \\
        -alias debug -keyalg RSA -dname CN=Debug
      jarsigner -keystore debug.p12 -storepass:env UPLOAD_KEY_PASSWORD "$APP_BUNDLE" debug
      # Systems without zip make the same bundle again instead of removing the old signature.
      command -v zip >/dev/null || zip() { jar --create --file "$3" --no-manifest classes.dex; }
      keytool -genkeypair -keystore company.p12 -storepass:env UPLOAD_KEY_PASSWORD \\
        -alias upload -keyalg RSA -dname CN=Test
      UPLOAD_KEYSTORE=$(base64 < company.p12)
      ${script(steps[sign])}
      jarsigner -J-Duser.language=en -verify -strict -keystore company.p12 \\
        -storepass:env UPLOAD_KEY_PASSWORD "$APP_BUNDLE" upload
      jar --list --file "$APP_BUNDLE" | grep '[.]SF$'
    `,
  });
  assert.equal(result.status, 0, result.stderr + result.stdout);
  assert.match(result.stdout, /jar verified\./);
  assert.deepEqual(result.stdout.match(/META-INF\/.*\.SF/g), ['META-INF/UPLOAD.SF']);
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
      encoding,
    });
  const home = 'https://learn.example.org/team';
  assert.equal(run(home).status, 0);
  const rejected = run(home + '/learner');
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /LMS_URL/);
});
