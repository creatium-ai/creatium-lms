// The address a directory sends to is shown by the web app, so it needs the setting as the API does.
import { strict as assert } from 'node:assert';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { URL } from 'node:url';
import { settings } from '../../deploy/one-container/start.mjs';

// Reuse the YAML parser from the web app's deployment test.
const { parse } = createRequire(new URL('../../apps/web/package.json', import.meta.url))('yaml');

test('the one container gives the web app the same SCIM address as the API', () => {
  const secret = randomBytes(24).toString('hex');
  const { api, web } = settings({
    PUBLIC_URL: 'https://learn.example.org',
    DATABASE_URL: `postgres://lms:${secret}@db/lms`,
    APP_SECRET: randomBytes(32).toString('hex'),
    BOOTSTRAP_ADMIN_EMAIL: 'admin@example.org',
  });
  assert.equal(api.SCIM_BASE_URL, 'https://learn.example.org/scim/v2');
  assert.equal(web.SCIM_BASE_URL, api.SCIM_BASE_URL);
});

test('the one-click server gives the web app the same SCIM address as the API', () => {
  const script = readFileSync('deploy/one-click/server.sh', 'utf8');
  const [, file] = /cat >server\.yml <<'YAML'\n([\s\S]*?)\nYAML\n/.exec(script);
  const { api, web } = parse(file).services;
  assert.equal(api.environment.SCIM_BASE_URL, '${SERVICE_URL_WEB}/scim/v2');
  assert.equal(web?.environment.SCIM_BASE_URL, api.environment.SCIM_BASE_URL);
});
