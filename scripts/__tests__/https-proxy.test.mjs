import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const read = (path) => readFileSync(path, 'utf8');
const COMPOSE = read('deploy/compose/docker-compose.yml');
const CADDYFILE = read('deploy/compose/Caddyfile');
const GOOD = {
  LMS_WEB_URL: 'https://learn.example.org',
  KC_HOSTNAME: 'https://auth.example.org',
  KC_PROXY_HEADERS: 'xforwarded',
  SCORM_CONTENT_ORIGIN: '',
  TLS_CERT_DIR: '',
};

/** Runs the start script with its container paths moved into a folder and Caddy replaced. */
function start(t, env = {}, certs = []) {
  const dir = mkdtempSync(join(tmpdir(), 'https-proxy-'));
  t.after(() => rmSync(dir, { recursive: true }));
  for (const name of certs) writeFileSync(join(dir, name), 'x');
  const script = read('deploy/compose/https-proxy.sh')
    .replace('config=/tmp/Caddyfile', `config=${dir}/Caddyfile`)
    .replace('/etc/caddy/Caddyfile', 'deploy/compose/Caddyfile')
    .replace('"/certs/$file"', `"${dir}/$file"`)
    .replace('exec caddy run', 'echo "TLS_FILES=$TLS_FILES"; exec echo caddy run');
  const run = spawnSync('sh', ['-c', script], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, ...GOOD, ...env },
  });
  const config = run.status === 0 ? read(join(dir, 'Caddyfile')) : '';
  return { ...run, config };
}

test('good addresses start the proxy with the Caddyfile as it is', (t) => {
  const run = start(t);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^TLS_FILES=\ncaddy run --config /);
  assert.equal(run.config, CADDYFILE);
});

for (const [name, value] of [
  ['LMS_WEB_URL', ''],
  ['LMS_WEB_URL', 'http://localhost:3000'],
  ['LMS_WEB_URL', 'https://'],
  ['LMS_WEB_URL', 'https://learn.example.org/'],
  ['LMS_WEB_URL', 'https://learn.example.org/lms'],
  ['LMS_WEB_URL', 'https://learn.example.org:8443'],
  ['LMS_WEB_URL', 'https://a.example.org {'],
  ['KC_HOSTNAME', 'auth.example.org'],
  ['KC_HOSTNAME', 'https://LEARN.example.org'],
  ['KC_PROXY_HEADERS', ''],
  ['SCORM_CONTENT_ORIGIN', 'https://learn.example.org'],
  ['SCORM_CONTENT_ORIGIN', 'https://content.example.net/x'],
  ['SCORM_CONTENT_ORIGIN', 'https://*.content.example.net'],
  ['TLS_CERT_DIR', '/etc/none'],
]) {
  test(`refuses ${name}=${value} and names the setting`, (t) => {
    const run = start(t, { [name]: value });
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, new RegExp(`ERROR: .*${name}`));
    assert.doesNotMatch(run.stdout, /caddy run/);
  });
}

test('a content host is added only for a public address', (t) => {
  assert.equal(start(t, { SCORM_CONTENT_ORIGIN: 'http://127.0.0.1:4000' }).config, CADDYFILE);
  const { config } = start(t, { SCORM_CONTENT_ORIGIN: 'https://content.example.net' });
  assert.ok(
    config.endsWith(
      '\nhttps://content.example.net {\n\timport site\n\treverse_proxy api:4000\n}\n',
    ),
  );
});

test('your own certificate is used, and allows a wildcard content host', (t) => {
  const run = start(
    t,
    { TLS_CERT_DIR: '/etc/certs', SCORM_CONTENT_ORIGIN: 'https://*.content.example.net' },
    ['fullchain.pem', 'privkey.pem'],
  );
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /TLS_FILES=tls \/certs\/fullchain\.pem \/certs\/privkey\.pem\n/);
  assert.match(run.config, /\nhttps:\/\/\*\.content\.example\.net \{/);
});

test('half a certificate stops the proxy instead of asking for a public one', (t) => {
  const run = start(t, { TLS_CERT_DIR: '/etc/certs' }, ['fullchain.pem']);
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /TLS_CERT_DIR .*privkey\.pem/);
});

test('addresses that are keys stay out of the error log', () => {
  const [options] = CADDYFILE.split('\n(site) {');
  const [, pattern, replacement] =
    /\n\tlog \{\n\t\tformat filter \{\n\t{3}request>uri regexp "(.+)" "(.+)"\n/.exec(options);
  assert.match(options, /\n\t{3}request>headers>Referer delete\n\t{2}\}\n\t\}\n\}\n/);
  // Caddy reads a pattern as Go does, and this one means the same here.
  const logged = (uri) =>
    uri.replaceAll(new RegExp(pattern, 'g'), replacement.replace('${1}', '$1'));
  const key = 'a-b_'.repeat(10) + 'xyz';
  const encoded = key.replaceAll('-', '%2D').replaceAll('_', '%5f');
  const cutOff = key.slice(0, 24);
  for (const [address, said] of [
    [`/learner-api/calendar/${key}.ics`, '/learner-api/calendar/REDACTED'],
    [`/learner-api/calendar//${key}.ics`, '/learner-api/calendar//REDACTED'],
    [`/learner-api/calendar/%0a${key}`, '/learner-api/calendar/%0aREDACTED'],
    [`/learner-api/calendar/%0a/${cutOff}`, '/learner-api/calendar/%0a/REDACTED'],
    [`/learner-api/calendar/${encoded}`, '/learner-api/calendar/REDACTED'],
    [`/learner-api/calendar/%${key}`, '/learner-api/calendar/%REDACTED'],
    [`/learner-api/calendar%2f${key}`, '/learner-api/calendar%2fREDACTED'],
    [`/learner-api/calendar/?x=${key}`, '/learner-api/calendar/?x=REDACTED'],
    [`/learner-api/calendar?x=${key}&y=1`, '/learner-api/calendar?x=REDACTED&y=1'],
    [`/Calendar/x/${encoded}`, '/Calendar/x/REDACTED'],
    [`/invite/${key}`, '/invite/REDACTED'],
    [`/north-school/invite/${key}?from=mail`, '/north-school/invite/REDACTED?from=mail'],
    [`/learner-api/media/videos/${key}`, '/learner-api/media/videos/REDACTED'],
    [`/s/${key}/index.html`, '/s/REDACTED/index.html'],
    [
      `/cmi5/play/${key}/a.html?fetch=https%3A%2F%2Fc.example.net%2Fcmi5%2Ffetch%2F${key}&x=1`,
      '/cmi5/play/REDACTED/a.html?fetch=https%3A%2F%2Fc.example.net%2Fcmi5%2Ffetch%2FREDACTED&x=1',
    ],
    ['/courses/1/items/2', '/courses/1/items/2'],
    ['/learner-api/me/calendar-link', '/learner-api/me/calendar-link'],
    [
      '/admin/people/0b0e7a52-6f1c-4d0e-9d57-2f5f0c9a1e11',
      '/admin/people/0b0e7a52-6f1c-4d0e-9d57-2f5f0c9a1e11',
    ],
  ]) {
    assert.equal(logged(address), said);
    for (const secret of [key, encoded, cutOff]) assert.ok(!logged(address).includes(secret));
  }
});

test('Compose gives the proxy every setting it reads, and starts it only on request', () => {
  const proxy = COMPOSE.slice(COMPOSE.indexOf('\n  proxy:\n'), COMPOSE.indexOf('\nvolumes:\n'));
  assert.match(proxy, /\n {4}profiles: \[https\]\n/);
  const used = [...CADDYFILE.matchAll(/\{\$([A-Z_]+)\}/g)].map((found) => found[1]);
  const names = new Set([...used, ...Object.keys(GOOD)]);
  names.delete('TLS_FILES'); // set by the start script
  for (const name of names) assert.ok(proxy.includes(`\n      ${name}: \${${name}:-`), name);
});

test('.env.example shows the settings, commented out, so the proxy starts off', () => {
  const example = read('.env.example');
  for (const name of ['COMPOSE_PROFILES', 'KC_HOSTNAME', 'LMS_WEB_PORT', 'LMS_API_PORT']) {
    assert.match(example, new RegExp(`^# ${name}=`, 'm'), name);
    assert.doesNotMatch(example, new RegExp(`^${name}=`, 'm'), name);
  }
});
