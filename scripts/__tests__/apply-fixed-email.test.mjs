import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { test } from 'node:test';

const realm = JSON.parse(readFileSync('deploy/keycloak/lms-realm.json', 'utf8'));
const ours = JSON.parse(
  realm.components['org.keycloak.userprofile.UserProfileProvider'][0].config[
    'kc.user.profile.config'
  ][0],
);
const editors = (profile, name) =>
  profile.attributes.find((attribute) => attribute.name === name).permissions.edit;
const withEmailEditors = (edit) => {
  const profile = structuredClone(ours);
  profile.attributes.find(({ name }) => name === 'email').permissions.edit = edit;
  return profile;
};
// The way Keycloak's own CLI prints JSON: a list of plain values stays on one line.
const printed = (profile) =>
  JSON.stringify(profile, null, 2)
    .replace(
      /\[\s+("[^"]*"(?:,\s+"[^"]*")*)\s+\]/g,
      (_, list) => `[ ${list.replace(/\s+/g, ' ')} ]`,
    )
    .replace(/": /g, '" : ');

// Runs the real script against a stand-in for the admin CLI that keeps the profile in a file.
function run(t, saved, { lost = '' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'email-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  copyFileSync('deploy/keycloak/apply-fixed-email.sh', join(dir, 'apply.sh'));
  writeFileSync(join(dir, 'saved.json'), saved);
  writeFileSync(
    join(dir, 'kcadm.sh'),
    `#!/bin/bash
    echo "$*" >> calls
    case "$1" in
      get) cat saved.json ;;
      update) cat > sent.json; [[ -n "$LOST" ]] || cp sent.json saved.json ;;
    esac
    `,
    { mode: 0o755 },
  );
  const done = spawnSync('bash', ['-c', 'PATH="$PWD:$PATH" bash ./apply.sh'], {
    cwd: dir,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, KC_CLI_PASSWORD: 'test-password', LOST: lost },
  });
  const sent = join(dir, 'sent.json');
  const calls = readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n');
  assert.ok(calls.every((call) => !call.includes('test-password')));
  return {
    ...done,
    verbs: calls.map((call) => call.split(' ')[0]),
    sent: existsSync(sent) ? JSON.parse(readFileSync(sent, 'utf8')) : null,
  };
}

test('in a new realm people keep their names up to date, and only an administrator the email', () => {
  assert.deepEqual(editors(ours, 'email'), ['admin']);
  assert.deepEqual(editors(ours, 'firstName'), ['admin', 'user']);
  assert.deepEqual(editors(ours, 'lastName'), ['admin', 'user']);
});

test('a running realm gets the same, and nothing else in its profile changes', (t) => {
  const before = withEmailEditors(['admin', 'user']);
  before.attributes.push({
    name: 'emailOfManager',
    permissions: { view: ['admin'], edit: ['admin', 'user'] },
  });
  const { stdout, stderr, status, sent, verbs } = run(t, printed(before));
  assert.equal(status, 0, stderr);
  assert.equal(stdout.trim(), 'applied');
  assert.deepEqual(verbs, ['get', 'update', 'get']);
  const wanted = structuredClone(before);
  wanted.attributes.find(({ name }) => name === 'email').permissions.edit = ['admin'];
  assert.deepEqual(sent, wanted);
});

test('a realm that has it already is not written to', (t) => {
  const { stdout, verbs } = run(t, printed(ours));
  assert.equal(stdout.trim(), 'unchanged');
  assert.deepEqual(verbs, ['get']);
});

test('it fails loudly when it cannot tell, or when Keycloak did not keep the change', (t) => {
  const unknown = run(t, '{ "attributes" : [ ] }');
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /no line in the user profile says who may edit the email/);
  assert.equal(unknown.sent, null);
  const lost = run(t, printed(withEmailEditors(['admin', 'user'])), { lost: 'yes' });
  assert.equal(lost.status, 1);
  assert.match(lost.stderr, /was not saved as asked/);
});

test('every image and Compose has the script, and each start runs it', () => {
  for (const path of [
    'deploy/docker/keycloak.Dockerfile',
    'deploy/one-container/Dockerfile',
    'deploy/compose/docker-compose.yml',
  ]) {
    assert.match(readFileSync(path, 'utf8'), /apply-fixed-email\.sh.*\/opt\/keycloak\/bin\//, path);
  }
  assert.match(
    readFileSync('deploy/docker/keycloak-start.sh', 'utf8'),
    /^ {2}apply apply-fixed-email\.sh /m,
  );
});
