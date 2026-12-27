import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const services = Object.fromEntries(
  readFileSync('render.yaml', 'utf8')
    .split(/^services:$/m)[1]
    .split(/^  - type: /m)
    .slice(1)
    .map((text) => [/^    name: (\S+)$/m.exec(text)[1], text]),
);

/** The text of one variable of a service, without its name and comment. */
function variable(service, key) {
  const found = services[service]
    .split(/^      - key: /m)
    .slice(1)
    .find((entry) => /^\S+/.exec(entry)[0] === key);
  assert.ok(found, `${service} needs ${key}`);
  return found.split('\n').slice(1).join('\n').trim();
}

const from = (name, key) => `fromService: { type: web, name: ${name}, envVarKey: ${key} }`;

test('Render asks for nothing', () => {
  const asked = Object.entries(services).flatMap(([name, text]) =>
    text
      .split(/^      - key: /m)
      .slice(1)
      .filter((entry) => /^\s+sync: false\b/m.test(entry))
      .map((entry) => `${name} ${/^\S+/.exec(entry)[0]}`),
  );
  assert.deepEqual(asked, []);
});

test('the services take their public addresses from each other', () => {
  for (const name of ['api', 'auth']) {
    // LMS_WEB_URL itself stays out, or a sync would overwrite a custom domain.
    assert.equal(variable(name, 'LMS_WEB_DEFAULT_URL'), from('web', 'RENDER_EXTERNAL_URL'));
    assert.doesNotMatch(services[name], /key: LMS_WEB_URL\b/);
  }
  for (const name of ['api', 'web']) {
    assert.equal(variable(name, 'KEYCLOAK_PUBLIC_URL'), from('auth', 'RENDER_EXTERNAL_URL'));
  }
});

test('sign-in asks nobody for an authenticator code, unless someone set that by hand', () => {
  assert.match(variable('auth', 'REQUIRE_ADMIN_MFA_DEFAULT'), /^value: 'false'$/m);
  // The setting itself stays out, or a sync would overwrite the choice of an install.
  assert.doesNotMatch(Object.values(services).join(''), /key: REQUIRE_ADMIN_MFA\b(?!_)/);
});

test('the first visitor creates the admin, so no other first admin is set', () => {
  assert.equal(variable('api', 'FIRST_ADMIN_PAGE'), "value: 'true'");
  const text = Object.values(services).join('');
  assert.doesNotMatch(text, /key: (BOOTSTRAP_ADMIN_EMAIL|FIRST_ADMIN_PASSWORD)\b/);
});

test('the API gets its own key for the AI provider keys an admin saves', () => {
  // Render makes a base64-encoded 256-bit value, which is what the API asks for.
  assert.equal(variable('api', 'CONNECTOR_SECRETS_KEY'), 'generateValue: true');
});

test('an invite can make sign-in accounts: both sides have the same client and secret', () => {
  const id = 'SIGN_IN_ACCOUNTS_CLIENT_ID';
  const secret = 'SIGN_IN_ACCOUNTS_CLIENT_SECRET';
  assert.equal(variable('api', id), variable('auth', id));
  assert.equal(variable('auth', secret).split(' #')[0], 'generateValue: true');
  assert.equal(variable('api', secret), from('auth', secret));
  assert.equal(variable('api', 'SIGN_IN_ACCOUNTS_URL'), from('auth', 'RENDER_EXTERNAL_URL'));
});
