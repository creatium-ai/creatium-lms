import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const realm = JSON.parse(readFileSync('deploy/keycloak/lms-realm.json', 'utf8'));

test('invitation eligibility is an explicit non-default role with opt-in on both services', () => {
  const role = realm.roles.realm.find((item) => item.name === 'lms-email-invite');
  assert.ok(role);
  assert.ok(!role.composite);
  assert.ok(!realm.defaultRoles?.includes(role.name));
  const compose = readFileSync('deploy/compose/docker-compose.yml', 'utf8');
  assert.equal(compose.split('LMS_EMAIL_CODE: ${LMS_EMAIL_CODE:-false}').length - 1, 2);
  assert.equal(
    compose.split('LMS_INVITE_EMAIL_CODE: ${LMS_INVITE_EMAIL_CODE:-false}').length - 1,
    2,
  );
});
