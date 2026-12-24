import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const provider = 'deploy/keycloak/email-code';
const templates = provider + '/resources/theme-resources/templates';
const learner = 'deploy/keycloak/themes/open-lms/login/resources/learner';

test('the Forge challenge uses a single inset focus ring, glass slots and a full width back action', () => {
  const css = read(learner + '/learner.css');
  assert.match(css, /\.lms-code-field:focus-within \.current\s*\{[^}]*box-shadow:\s*inset/);
  assert.match(css, /#lms-code-more #lms-change-email\s*\{[^}]*width: 100%/);
  assert.match(css, /--digit-bg: rgb\(255 255 255 \/ 6%\)/);
  assert.match(css, /\.lms-digits span\s*\{[^}]*border: 1px solid var\(--digit-line\)/);
  assert.match(css, /--digit-line: rgb\(255 255 255 \/ 82%\)/);
  assert.match(css, /#lms-email-code\s*\{[^}]*gap: 20px/);
  assert.match(css, /#kc-header-wrapper:has\(img\) small\s*\{[^}]*display: inline/);
});

test('the web hint selects only the two email forms, with the normal theme as fallback', () => {
  const form = read(provider + '/java/openlms/signin/EmailCodeForm.java');
  assert.ok(form.includes('state != null && state.startsWith("learner-")'));
  assert.equal(form.match(/portalForm\(context\)/g)?.length, 2);
  for (const step of ['code', 'email']) {
    assert.ok(
      read(templates + '/sign-in-' + step + '.ftl').includes('<#include "portal-style.ftl">'),
    );
  }
  assert.match(read(templates + '/portal-style.ftl'), /<#if learnerView!false>/);
});

test('the learner uses the public dark-surface logo from the install', () => {
  const header = read(templates + '/portal-style.ftl');
  assert.match(header, /data-logo="\$\{properties.learnerLogo/);
  const hash = createHash('sha256')
    .update(read(learner + '/brand.js'))
    .digest('hex')
    .slice(0, 8);
  assert.ok(header.includes('learner/brand.js?v=' + hash));
  assert.ok(read(learner + '/../../theme.properties').includes('learnerLogo=${env.LMS_LOGO:}'));
  const compose = read('deploy/compose/docker-compose.yml');
  assert.match(compose, /KC_PROXY_HEADERS:[^\n]*\n\s+LMS_LOGO: \$\{LMS_LOGO:-\}/);
});

test('the learner stylesheet version follows its contents and uses the studio background', () => {
  const css = read(learner + '/learner.css');
  const version = createHash('sha256').update(css).digest('hex').slice(0, 8);
  assert.ok(read(templates + '/portal-style.ftl').includes('learner/learner.css?v=' + version));
  assert.ok(css.includes('room.webp'));
  assert.ok(
    readFileSync(learner + '/room.webp').equals(
      readFileSync('apps/web/app/(learner)/_themes/studio/room.webp'),
    ),
  );
});

test('the name step loads the same versioned learner assets as the code step', () => {
  const profile = read(learner + '/../js/profile.js');
  for (const file of ['learner.css', 'brand.js']) {
    const hash = createHash('sha256')
      .update(read(learner + '/' + file))
      .digest('hex')
      .slice(0, 8);
    assert.ok(profile.includes(file + '?v=' + hash));
  }
  const version = createHash('sha256').update(profile).digest('hex').slice(0, 8);
  assert.ok(read(learner + '/../../theme.properties').includes('js/profile.js?v=' + version));
});
