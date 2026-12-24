import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(
  'deploy/keycloak/themes/open-lms/login/resources/css/open-lms.css',
  'utf8',
);
const PAGE = '.pf-v5-c-login__main-body:has(> #kc-reset-password-form)';

// Keycloak prints the explanation after the form. Its block is shared, so each rule names the page.
test('the page that sends a reset link explains itself above the field, and no other page moves', () => {
  const all = [...css.matchAll(/^([^{}@/]*(?:#kc-info\b|__main-footer\b)[^{}]*)\{([^}]*)\}/gm)];
  const rules = all.filter(([, selector]) => selector.trimStart().startsWith(`${PAGE} `));
  assert.equal(rules.length, 2);
  for (const [rule] of all.filter((one) => !rules.includes(one))) {
    assert.doesNotMatch(rule, /\border:/);
  }
  const [[, , place], [, , look]] = rules;
  assert.match(place, /order: -1;/);
  assert.match(look, /border: 0;/);
  assert.match(look, /text-align: start;/);
});
