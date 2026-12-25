// The start script that takes the authenticator app out of signing in, on a stand-in for Keycloak.
// email-code-test.sh, forgot-password-test.sh and admin-otp.yml walk the same on a real one.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { applyReset, applyScript, builtRealm, MAIL, oldRealm } from './password-reset-run.mjs';
import { askingRealmFile, newRealmFile } from './realm-file.mjs';

const MARK = 'lms.authenticator-step';
const PARTS = [
  'LMS admin OTP',
  'LMS voluntary OTP',
  'LMS SSO admin OTP',
  'LMS SSO voluntary OTP',
  'LMS reset code',
  'LMS reset admin without a code',
];

/**
 * A realm that asks for a code, or as another `template` makes it. `without` leaves out whole flows,
 * as an older realm does.
 */
function newRealm({ without = [], template = askingRealmFile() } = {}) {
  const flows = template.authenticationFlows
    .filter(({ alias }) => !without.includes(alias))
    .map(({ alias, topLevel }) => ({ id: `flow ${alias}`, alias, topLevel: topLevel === true }));
  const steps = template.authenticationFlows.flatMap(({ alias, authenticationExecutions }) =>
    authenticationExecutions.map(({ flowAlias, authenticator, requirement, priority }, place) => ({
      id: `${alias}-${place}`.replaceAll(' ', '-'),
      parentFlow: `flow ${alias}`,
      ...(flowAlias ? { flowId: `flow ${flowAlias}` } : { authenticator }),
      requirement,
      priority,
    })),
  );
  return {
    realm: { browserFlow: 'LMS browser', attributes: { kept: 'yes', ...template.attributes } },
    setup: { alias: 'CONFIGURE_TOTP', enabled: true, priority: 77 },
    flows,
    steps,
  };
}

const start = (t, state, REQUIRE_ADMIN_MFA) =>
  applyScript(t, 'apply-authenticator-step.sh', state, { REQUIRE_ADMIN_MFA });
const partOf = (state, alias) => {
  const flow = state.flows.find((one) => one.alias === alias);
  return state.steps.find((step) => step.flowId === flow.id);
};
const requirements = (state) => PARTS.map((alias) => partOf(state, alias).requirement);
const all = (requirement) => PARTS.map(() => requirement);
const others = (state) =>
  state.steps.filter((step) => !PARTS.some((alias) => partOf(state, alias) === step));

for (const value of ['', 'false']) {
  test(`with "${value}" every part that asks for a code is off, and nothing else changes`, (t) => {
    const before = newRealm();
    const { status, said, after, verbs } = start(t, before, value);
    assert.deepEqual([status, said], [0, 'turned off']);
    assert.deepEqual(requirements(after), all('DISABLED'));
    assert.deepEqual(others(after), others(before));
    assert.deepEqual(after.setup, { ...before.setup, enabled: false });
    assert.deepEqual(after.realm.attributes, { kept: 'yes', [MARK]: 'off' });
    // Nothing is ever deleted, and no call names a person.
    assert.ok(verbs.every((verb) => ['get', 'update'].includes(verb)));
  });
}

// Keycloak answers before this script has run, so a new install must not depend on it.
test('a new install asks nobody for a code from its first moment', (t) => {
  const before = newRealm({ template: newRealmFile() });
  assert.deepEqual(requirements(before), all('DISABLED'));
  assert.equal(before.realm.attributes[MARK], 'off');
  const { after } = start(t, before, 'false');
  assert.deepEqual(after.steps, before.steps);
  assert.deepEqual(after.realm, before.realm);
});

test('a new install that requires a code gets every part of it', (t) => {
  const { said, after } = start(t, newRealm({ template: newRealmFile() }), 'true');
  assert.equal(said, 'turned on');
  assert.deepEqual(after.steps, newRealm().steps);
  assert.equal(after.setup.enabled, true);
});

test('a second start changes nothing', (t) => {
  const { after } = start(t, newRealm(), 'false');
  const again = start(t, after, 'false');
  assert.equal(again.said, 'unchanged');
  assert.ok(again.verbs.every((verb) => verb === 'get'));
  assert.deepEqual(again.after, after);
});

test('an install that requires a code keeps every part as it is', (t) => {
  for (const value of ['true', 'yes']) {
    const before = newRealm();
    const { said, after, verbs } = start(t, before, value);
    assert.equal(said, 'unchanged');
    assert.deepEqual(after, before);
    assert.deepEqual(verbs, ['get']);
  }
});

test('requiring it later puts back exactly what was there', (t) => {
  const before = newRealm();
  const { after: off } = start(t, before, 'false');
  const { said, after } = start(t, off, 'true');
  assert.equal(said, 'turned on');
  assert.deepEqual(after.steps, before.steps);
  assert.deepEqual(after.setup, before.setup);
  assert.equal(start(t, after, 'true').said, 'unchanged');
  assert.equal(start(t, after, 'false').said, 'turned off');
});

test('a part that someone made harder by hand stays that way', (t) => {
  const state = newRealm();
  partOf(state, 'LMS admin OTP').requirement = 'REQUIRED';
  const { after } = start(t, state, 'false');
  assert.equal(partOf(after, 'LMS admin OTP').requirement, 'REQUIRED');
});

test('a realm with sign-in steps of its own is left alone', (t) => {
  const state = newRealm();
  state.realm.browserFlow = 'my own';
  const { said, after } = start(t, state, 'false');
  assert.match(said, /^left alone: /);
  assert.deepEqual(after, state);
});

test('an older realm without the flows for schools and new passwords works too', (t) => {
  const without = ['LMS after SSO', 'LMS reset password'];
  const { status, after } = start(t, newRealm({ without }), 'false');
  assert.equal(status, 0);
  assert.equal(partOf(after, 'LMS admin OTP').requirement, 'DISABLED');
});

test('a start that is cut off is finished by the next one', (t) => {
  const { after: off, verbs } = start(t, newRealm(), 'false');
  // Right after the first mark, between two parts, and at the very last call.
  for (const failAt of [3, 7, verbs.length]) {
    const cut = start(t, { ...newRealm(), failAt }, 'false');
    assert.equal(cut.status, 1);
    assert.equal(cut.after.realm.attributes[MARK], 'changing', `cut off at call ${failAt}`);
    const { after } = start(t, { ...cut.after, failAt: undefined }, 'false');
    assert.deepEqual(after, off);
    // And requiring it instead gives all of it back.
    const required = start(t, { ...cut.after, failAt: undefined }, 'true').after;
    assert.deepEqual(requirements(required), all('CONDITIONAL'), `cut off at call ${failAt}`);
    assert.equal(required.setup.enabled, true);
  }
});

test('requiring it says so before the first part is switched, and is finished if cut off', (t) => {
  const { after: off } = start(t, newRealm(), 'false');
  const { after: on, verbs } = start(t, off, 'true');
  assert.deepEqual(
    verbs.slice(0, 2),
    ['get', 'update'],
    'the mark comes before the flows are read',
  );
  for (const failAt of [3, 7, verbs.length]) {
    const cut = start(t, { ...off, failAt }, 'true');
    assert.equal(cut.status, 1);
    assert.equal(cut.after.realm.attributes[MARK], 'changing', `cut off at call ${failAt}`);
    const again = start(t, { ...cut.after, failAt: undefined }, 'true');
    assert.equal(again.said, 'turned on');
    assert.deepEqual(again.after, on);
  }
});

const RESET = ['LMS reset code', 'LMS reset admin without a code'];
const resetParts = (state) => RESET.map((alias) => partOf(state, alias).requirement);

test('"Forgot password?" can still be turned on, on a new realm and on one from before it', (t) => {
  for (const state of [oldRealm(), builtRealm(t)]) {
    state.realm.attributes = { ...state.realm.attributes, [MARK]: 'off' };
    const { said, after } = applyReset(t, state, MAIL);
    assert.equal(said, 'turned on');
    assert.deepEqual(resetParts(after), ['DISABLED', 'DISABLED']);
    assert.equal(applyReset(t, after, MAIL).said, 'turned on', 'the next start');
  }
});

test('the reset asks for a code again once the install requires one', (t) => {
  const state = { ...builtRealm(t), setup: { enabled: true } };
  state.realm = { ...state.realm, browserFlow: 'LMS browser' };
  const off = applyReset(t, start(t, state, 'false').after, MAIL).after;
  assert.deepEqual(resetParts(off), ['DISABLED', 'DISABLED']);
  const { after } = applyReset(t, start(t, off, 'true').after, MAIL);
  assert.deepEqual(resetParts(after), ['CONDITIONAL', 'CONDITIONAL']);
});
