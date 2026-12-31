import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(
  'deploy/keycloak/themes/open-lms/login/resources/css/open-lms.css',
  'utf8',
).replaceAll('\r\n', '\n');

// "Forgot your password?" has 320px on a computer and 250px on a small phone. At the size of the
// other titles, 36px and 28px, it needs two lines there.
test('the title of the reset page is small enough for one line', () => {
  const [, rules] = css.match(/^body:has\(#kc-reset-password-form\) #kc-page-title \{([^}]*)\}/m);
  assert.match(rules, /^\s*font-size: 24px;$/m);
});

test('the other titles keep their size', () => {
  const sizes = [
    ...css.matchAll(
      /^ *:is\(#kc-header-wrapper p:first-of-type, #kc-page-title\) \{[^}]*?font-size: (\d+px);/gm,
    ),
  ].map(([, size]) => size);
  assert.deepEqual(sizes, ['28px', '36px']);
});
