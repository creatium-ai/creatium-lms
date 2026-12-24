import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { test } from 'node:test';
import { URL } from 'node:url';

const INSTALL = 'deploy/google-cloud/install.sh';
const server = readFileSync('deploy/one-click/server.sh', 'utf8');
const tutorial = readFileSync('deploy/google-cloud/tutorial.md', 'utf8');
const guide = readFileSync('docs/deploy.md', 'utf8');

/** Runs the installer against a gcloud that writes down what it was asked. */
function run({ args = [], input = '', says = {}, env = {} } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'gcloud-'));
  const log = path.join(dir, 'log');
  const kept = path.join(dir, 'startup');
  writeFileSync(log, '');
  const answers = {
    'projects list': 'first-project\nsecond-project',
    'billing projects describe': 'True',
    'addresses describe': '203.0.113.7',
    'instances describe': JSON.stringify({
      metadata: { items: [{ key: 'setup-code', value: 'abc123' }] },
    }),
    'get-guest-attributes': 'ready https://learn.203-0-113-7.sslip.io',
    ...says,
  };
  const cases = Object.entries(answers).map(([call, said]) => `*"${call}"*) echo '${said}' ;;`);
  const fake = path.join(dir, 'gcloud');
  writeFileSync(
    fake,
    `#!/bin/bash
echo "$*" >>'${log}'
for part in "$@"; do
  case "$part" in --metadata-from-file=startup-script=*) cp "\${part#*startup-script=}" '${kept}' ;; esac
done
case "$*" in
${cases.join('\n')}
esac
`,
  );
  chmodSync(fake, 0o755);
  const r = spawnSync('bash', [INSTALL, ...args], {
    input,
    encoding: 'utf8',
    timeout: 20_000,
    env: { PATH: `${dir}:${process.env.PATH}`, HOME: dir, GOOGLE_CLOUD_PROJECT: 'acme', ...env },
  });
  const calls = readFileSync(log, 'utf8').trim().split('\n');
  const startup = () => readFileSync(kept, 'utf8');
  return { ...r, calls, startup, made: (what) => calls.find((call) => call.includes(what)) };
}

test('pressing Enter twice installs it and ends with the link', () => {
  const r = run({ input: '\n\n' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /https:\/\/learn\.203-0-113-7\.sslip\.io\/admin#setup=abc123\n/);
  assert.match(
    r.made('instances create'),
    /--zone=us-central1-a .*--no-service-account --no-scopes/,
  );
  assert.match(r.made('firewall-rules create'), /--allow=tcp:80,tcp:443,udp:443 /);
  assert.ok(
    r.calls.every((call) => !/^compute|^services/.test(call)),
    'the project is always named',
  );
});

test('the server gets its address and a new code, and the same version of the files', () => {
  const r = run({ input: '2\n\n' });
  assert.match(r.made('instances create'), /--zone=europe-west1-b/);
  assert.match(r.made('addresses create'), /--region=europe-west1 /);
  const [first, settings, ...rest] = r.startup().split('\n');
  assert.equal(first, '#!/bin/bash');
  assert.match(
    settings,
    /PUBLIC_IP='203\.0\.113\.7' SETUP_CODE='[0-9a-f]{32}' OPEN_LMS_REF='[0-9a-f]{40}'/,
  );
  assert.equal(rest.join('\n'), server);
  const [code] = /[0-9a-f]{32}/.exec(settings);
  assert.ok(r.made('instances create').includes(`setup-code=${code}`));
  assert.ok(!r.stdout.includes(code));
});

test('running it again makes nothing and shows the link of the server that is there', () => {
  const r = run({ says: { 'instances list': 'asia-south1-a' } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /#setup=abc123/);
  assert.equal(r.made(' create '), undefined);
  assert.match(r.made('get-guest-attributes'), /--zone=asia-south1-a/);
});

test('without a project it asks which one', () => {
  const r = run({ input: '2\n\n\n', env: { GOOGLE_CLOUD_PROJECT: '' } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.made('instances create'), /--project=second-project/);
});

test('a project without billing is told where to add it, before anything is made', () => {
  const r = run({ says: { 'billing projects describe': 'False' } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /billing\/linkedaccount\?project=acme/);
  assert.equal(r.made('create'), undefined);
});

test('what went wrong on the server is what the person reads', () => {
  const r = run({
    input: '\n\n',
    says: { 'get-guest-attributes': 'failed No certificate arrived.' },
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ERROR: No certificate arrived\. To start over/);
});

test('it deletes only after the word delete, and then everything it made', () => {
  const there = {
    'instances list': 'us-central1-a',
    'addresses list': 'us-central1',
    'firewall-rules list': 'open-lms-web',
    'networks list': 'open-lms',
  };
  const no = run({ args: ['--remove'], input: 'yes\n', says: there });
  assert.equal(no.status, 1);
  assert.equal(no.made(' delete '), undefined);

  const yes = run({ args: ['--remove'], input: 'delete\n', says: there });
  assert.equal(yes.status, 0, yes.stderr);
  const deleted = yes.calls.flatMap((call) => /compute (\S+) delete/.exec(call)?.[1] ?? []);
  assert.deepEqual(deleted, ['instances', 'addresses', 'firewall-rules', 'networks']);
});

test('it stops at a name that something else in the project has', () => {
  const theirs = { "networks list --filter=name=default AND NOT description='Made by": 'default' };
  const r = run({ input: '\n\n', says: theirs, env: { NAME: 'default' } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /already has something called default that this installer did not make/);
  assert.equal(r.made(' create '), undefined);
});

test('it marks what it makes, and looks for that mark before it deletes', () => {
  const made = run({ input: '\n\n' }).calls.filter((call) => call.includes(' create '));
  assert.equal(made.length, 4);
  assert.ok(made.every((call) => call.includes('--description=Made by the Open LMS installer')));

  const r = run({ args: ['--remove'], input: 'delete\n', env: { NAME: 'default' } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /made nothing called default/);
  assert.equal(r.made(' delete '), undefined);
  const looks = r.calls.filter((call) => /(networks|addresses|firewall-rules) list/.test(call));
  assert.equal(looks.length, 3);
  assert.ok(looks.every((call) => / AND description='Made by the Open LMS installer'/.test(call)));
});

test('an answer that fails is not taken for "nothing there"', () => {
  const r = run({ input: '\n\n', says: { 'instances list': "'; exit 1; echo '" } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Google Cloud did not answer/);
  assert.equal(r.made(' create '), undefined);
});

test('the button opens this repository with the guide beside it', () => {
  const [, link] = /\((https:\/\/shell\.cloud\.google\.com\/[^)]+)\)/.exec(guide);
  const { searchParams } = new URL(link);
  assert.equal(
    searchParams.get('cloudshell_git_repo'),
    'https://github.com/creatium-ai/creatium-lms',
  );
  readFileSync(searchParams.get('cloudshell_tutorial'));
  assert.match(tutorial, /<walkthrough-project-setup billing="true">/);
});

test('the server script downloads files that are there', () => {
  const [, files] = /for file in (.+); do/.exec(server);
  files.split(' ').forEach((file) => readFileSync(file));
});

test('the server script runs nothing when its download breaks off', () => {
  const r = spawnSync('bash', [], { input: server.slice(0, -6), encoding: 'utf8' });
  assert.equal(r.stdout, '');
});
