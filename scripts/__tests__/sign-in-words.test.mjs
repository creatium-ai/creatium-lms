import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { formatMessage, readMessages } from './theme-messages.mjs';

const messages = readMessages(
  'deploy/keycloak/themes/open-lms/login/messages/messages_en.properties',
);
const say = (key) => formatMessage(messages.get(key) ?? key);

const says = (what, words) =>
  test(what, () => {
    for (const [key, text] of Object.entries(words)) {
      assert.equal(say(key), text, key);
    }
  });

// Keycloak cleans this message, so it has plain tags only: no attribute, nothing to strip.
test("the head of every page is the web app's own sign-in heading, after the name or logo", () => {
  const copy = readFileSync('apps/web/app/admin/_entry/copy.ts', 'utf8');
  const [title, lead] = ['title', 'lead'].map(
    (key) => copy.match(new RegExp(`^  ${key}: '(.*)',`, 'm'))?.[1],
  );
  assert.ok(title && lead, 'the web app has both');
  assert.equal(
    formatMessage(messages.get('loginTitleHtml'), ['Northwind']),
    `<b>Northwind</b><p>${title}</p><p>${lead}</p>`,
  );
});

says('the field asks for the email the page before asked for, and still takes a username', {
  usernameOrEmail: 'Work email or username',
});

// Beside the name on the code page: it opens the sign-in page from the beginning. Keycloak uses the
// same words for the tip and for the name a screen reader says.
says('the round arrow says what it does', { restartLoginTooltip: 'Start again' });

// It can come right after an emailed code, so it says which code it wants.
says('the second step asks for the code of the authenticator app', {
  loginOtpOneTime: 'Code from your authenticator app',
  missingTotpMessage: 'Enter the code from your authenticator app.',
  invalidTotpMessage: "That code isn't right. Enter the newest one from your authenticator app.",
});

test('a locked account gets the same answer as a wrong code', () => {
  for (const kind of ['Temporarily', 'Permanently']) {
    assert.equal(say(`account${kind}DisabledMessageTotp`), say('invalidTotpMessage'));
  }
});

test('setting up the app takes plain words', () => {
  assert.equal(say('authenticatorCode'), 'Code from the app');
  const keys = [
    ...['loginTotpTitle', 'configureTotpMessage', 'reauthenticate', 'loginTotpDeviceName'],
    ...['loginTotpStep1', 'loginTotpStep2', 'loginTotpStep3', 'loginTotpStep3DeviceName'],
    ...['loginTotpUnableToScan', 'loginTotpScanBarcode', 'loginTotpManualStep2'],
    ...['loginTotpManualStep3', 'missingTotpDeviceNameMessage'],
  ];
  for (const key of keys) {
    // Without words of our own Keycloak shows its own, and `say` gives the key.
    assert.notEqual(say(key), key);
    assert.doesNotMatch(say(key), /\bOTP\b|barcode|re-?authenticate|application|generator/i, key);
  }
});

test('setting up the app names as many digits as the code has', () => {
  const realm = JSON.parse(readFileSync('deploy/keycloak/lms-realm.json', 'utf8'));
  const digits = say('loginTotpStep3').match(/(\d+)-digit/)?.[1];
  assert.equal(Number(digits), realm.otpPolicyDigits);
});

says('a person who forgot the password can ask for a link', {
  doForgotPassword: 'Forgot password?',
  emailForgotTitle: 'Forgot your password?',
  emailInstruction: "Enter your email and we'll send you a link to create a new one.",
  emailInstructionUsername: "Enter your username and we'll send you a link to create a new one.",
  backToLogin: 'Back to sign in',
});

test('asking for a link never tells whether the address has an account', () => {
  assert.equal(say('emailSentMessage'), 'If this address has an account, a link is on its way.');
});

says('the page for a new password asks for it twice, in plain words', {
  updatePasswordTitle: 'Create a new password',
  resetPasswordMessage: "Use a password you don't use anywhere else.",
  passwordNew: 'New password',
  passwordConfirm: 'New password again',
  logoutOtherSessions: 'Sign out on my other devices',
});

says('a new person is asked for their name in plain words', {
  loginProfileTitle: "What's your name?",
  updateProfileMessage: "You're almost in. Enter your name to finish signing in.",
  'error-user-attribute-required': 'Fill this in to continue.',
  'error-person-name-invalid-character': "A name can't have signs like &, # or a comma.",
});

// Keycloak ends every account change on this page, so it cannot name the password.
says('the last page is true for any account change', {
  accountUpdatedTitle: 'Your account is updated',
  accountUpdatedMessage: 'Your changes are saved. Go back to the LMS and sign in.',
  backToApplication: 'Go to the LMS',
});

says('a link that no longer works says what to do next', {
  expiredActionMessage:
    'This page or link has expired or was already used. Please start again from the sign-in page.',
  expiredActionTokenNoSessionMessage:
    'This link has expired or was already used. If you still need it, ask for a new one from the sign-in page.',
  expiredActionTokenSessionExistsMessage:
    'This link has expired or was already used. Sign in, or ask for a new link.',
  resetCredentialNotAllowedMessage:
    "Your password can't be reset here. Ask whoever looks after sign-in for help.",
});

// The reset flow names these two keys; Keycloak has no words for them and would show the key.
says('a person whose password cannot be reset here learns why', {
  resetOtherSignInMessage:
    "There is no password to reset here. Sign in the way you did before, for example with an emailed code or through your school or company. If you haven't joined yet, use the link in your invite.",
  resetAdminWithoutCodeMessage:
    'Your account needs a one-time code before its password can be reset here. Ask whoever looks after sign-in for help.',
});

test('instructions name the button that is on the page', () => {
  assert.equal(say('doSubmit'), 'Continue');
  for (const key of ['loginTotpStep3', 'verifyOAuth2DeviceUserCode']) {
    assert.match(say(key), /select Continue\b/, key);
  }
  for (const [key] of messages) {
    assert.doesNotMatch(say(key), /\bSubmit\b/, key);
  }
});

test('every apostrophe is doubled, or Java drops it and may hide a value', () => {
  for (const [key, raw] of messages) {
    assert.doesNotMatch(raw.replaceAll("''", ''), /'/, key);
  }
});
