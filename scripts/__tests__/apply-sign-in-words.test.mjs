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
import { formatMessage, readMessages } from './theme-messages.mjs';

const usual = readMessages(
  'deploy/keycloak/themes/open-lms/login/messages/messages_en.properties',
).get('loginTitleHtml');
const heading = (title, line) => `<b>{0}</b><p>${title}</p><p>${line}</p>`;
const USUAL_TITLE = 'Welcome back';
const USUAL_LINE = 'Courses, people and results in one place';

// Runs the real script against a stand-in for the admin CLI that knows the texts in `saved`.
function run(t, settings, saved = {}, realm = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'words-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  copyFileSync('deploy/keycloak/apply-sign-in-words.sh', join(dir, 'apply.sh'));
  copyFileSync('deploy/keycloak/password-reset-mail.sh', join(dir, 'password-reset-mail.sh'));
  writeFileSync(join(dir, 'saved.json'), JSON.stringify(saved, null, 2));
  writeFileSync(join(dir, 'realm.json'), JSON.stringify(realm, null, 2));
  writeFileSync(
    join(dir, 'kcadm.sh'),
    `#!/bin/bash
    echo "$1 $2" >> calls
    case "$1 $2" in
      'get realms/lms') cat realm.json ;;
      'update realms/lms')
        [[ "$*" == *' --merge -f - '* ]] || exit 2
        cat > update.json
        exit "\${UPDATE_STATUS:-0}" ;;
      'get localization/en') cat saved.json ;;
      'create localization/en') cat > sent.json ;;
    esac
    `,
    { mode: 0o755 },
  );
  const { stdout, stderr, status } = spawnSync(
    'bash',
    ['-c', 'PATH="$PWD:$PATH" bash ./apply.sh'],
    {
      cwd: dir,
      encoding: 'utf8',
      env: { PATH: process.env.PATH, KC_CLI_PASSWORD: 'test-password', ...settings },
    },
  );
  assert.equal(status, Number(settings.UPDATE_STATUS ?? 0), stderr);
  const body = (file) =>
    existsSync(join(dir, file)) ? JSON.parse(readFileSync(join(dir, file), 'utf8')) : null;
  return {
    said: stdout.trim(),
    calls: readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n').filter(Boolean),
    sent: body('sent.json'),
    update: body('update.json'),
  };
}

test('the realm gets the API name as plain text, once per change', (t) => {
  const realm = { displayName: 'Your LMS', displayNameHtml: '<img src="/logo.svg">' };
  for (const [LMS_NAME, displayName] of [
    ['  Acme  ', 'Acme LMS'],
    ['Helms', 'Helms LMS'],
    ['Acme-lMs', 'Acme-lMs'],
    ['LMS', 'LMS'],
    ['\u00a0Acme LMS\u00a0', 'Acme LMS'],
    ['ÉLMS', 'ÉLMS'],
    ['École "A" & <東京> \\ [1].*', 'École "A" & <東京> \\ [1].* LMS'],
  ]) {
    const first = run(t, { LMS_NAME }, {}, realm);
    assert.deepEqual(first.update, { displayName });
    assert.deepEqual(first.calls, ['get realms/lms', 'update realms/lms']);
    const again = run(t, { LMS_NAME }, {}, { ...realm, displayName });
    assert.deepEqual(again.calls, ['get realms/lms']);
    assert.equal(again.said, 'unchanged');
  }
});

test('a blank or absent name leaves the name in Keycloak alone', (t) => {
  for (const LMS_NAME of [undefined, '', '  \t ', '\u00a0\u3000']) {
    const { update, sent } = run(
      t,
      { LMS_NAME, LMS_SIGN_IN_TITLE: 'Hello' },
      {},
      { displayName: 'School' },
    );
    assert.equal(update, null);
    assert.equal(sent.loginTitleHtml, heading('Hello', USUAL_LINE));
  }
});

test('a custom heading stays in place when the install name changes', (t) => {
  const saved = { loginTitleHtml: 'Our heading' };
  const { update, calls } = run(t, { LMS_NAME: 'Acme', LMS_SIGN_IN_TITLE: 'Hello' }, saved);
  assert.deepEqual(update, { displayName: 'Acme LMS' });
  assert.deepEqual(calls, ['get realms/lms', 'update realms/lms', 'get localization/en']);
});

test('a failed name update fails the step so startup can retry', (t) => {
  const { said } = run(t, { LMS_NAME: 'Acme', UPDATE_STATUS: '1' });
  assert.equal(said, '');
});

test('the words that are not set are the ones of the theme', (t) => {
  assert.equal(usual, heading(USUAL_TITLE, USUAL_LINE));
  const title = run(t, { LMS_SIGN_IN_TITLE: 'Welcome' });
  assert.equal(title.said, 'applied');
  assert.deepEqual(title.sent, {
    loginTitleHtml: heading('Welcome', USUAL_LINE),
    lmsSignInWords: 'on',
  });
  const line = run(t, { LMS_SIGN_IN_TEXT: 'For our stores', LMS_SIGN_IN_TITLE: '  ' });
  assert.equal(line.sent.loginTitleHtml, heading(USUAL_TITLE, 'For our stores'));
});

test('any plain text reaches the page as it was written', (t) => {
  const { sent } = run(t, { LMS_SIGN_IN_TITLE: ` Bo's & "Co" <b> {1} \\ ü\nnow ` });
  const shown = formatMessage(sent.loginTitleHtml, ['Northwind']);
  assert.equal(
    shown,
    heading('Bo&#39;s &amp; &#34;Co&#34; &lt;b&gt; &#123;1&#125; &#92; ü now', USUAL_LINE).replace(
      '{0}',
      'Northwind',
    ),
  );
});

test('nothing is written when nothing changes', (t) => {
  assert.deepEqual(run(t, {}).calls, ['get localization/en']);
  const saved = { loginTitleHtml: heading('Welcome', USUAL_LINE), lmsSignInWords: 'on' };
  const again = run(t, { LMS_SIGN_IN_TITLE: 'Welcome' }, saved);
  assert.deepEqual([again.said, again.calls], ['unchanged', ['get localization/en']]);
});

test('empty settings take only our own words off again', (t) => {
  const saved = { loginTitleHtml: heading('Welcome', USUAL_LINE), lmsSignInWords: 'on' };
  const off = run(t, { LMS_SIGN_IN_TITLE: '' }, saved);
  assert.equal(off.said, 'turned off');
  assert.deepEqual(off.calls.slice(1), [
    'delete localization/en/loginTitleHtml',
    'delete localization/en/lmsSignInWords',
  ]);
  const theirs = { loginTitleHtml: 'Hello' };
  for (const settings of [{}, { LMS_SIGN_IN_TITLE: 'Welcome' }]) {
    const { said, calls } = run(t, settings, theirs);
    assert.match(said, /^left alone: /);
    assert.equal(calls.length, 1);
  }
});

test('a heading that an older version saved gets the words of this one', (t) => {
  const older = '<b>{0} <small>LMS</small></b><p>Welcome</p>';
  const saved = { loginTitleHtml: older, lmsSignInWords: 'on' };
  const { said, sent } = run(t, { LMS_SIGN_IN_TITLE: 'Welcome' }, saved);
  assert.equal(said, 'applied');
  assert.equal(sent.loginTitleHtml, heading('Welcome', USUAL_LINE));
});
