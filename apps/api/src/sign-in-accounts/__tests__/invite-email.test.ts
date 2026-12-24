import { expect, it, vi } from 'vitest';
import { accountSettings } from '../settings.js';
import { fetchHttp } from '../http.js';
import { keycloakAccounts } from '../keycloak.js';
import { ADMIN, SETTINGS, fakeHttp, ok, tokenAnswer } from './fake-http.js';
const email = 'person@example.org';
const person = { personId: 'p1', organisationId: 'o1', email, secondStep: false };
const user = { email, username: email, id: 'new-id', enabled: true, emailVerified: true };
const role = { name: 'lms-email-invite', id: 'role1' };
const created = { ...ok(undefined, 201), location: ADMIN + '/users/new-id' };
const empty = [ok([]), ok([])];
function setup(on = true) {
  const fake = fakeHttp(tokenAnswer());
  const accounts = keycloakAccounts(
    { ...SETTINGS, inviteEmailCode: on },
    { http: fake.http, log: vi.fn() },
  );
  return { ...fake, accounts };
}
it.each([
  ['john.smith+51@example.org', 'John', 'Smith'],
  ['alex+52@example.org', 'Alex', undefined],
  ['ana_maría-lopez@example.org', 'Ana', 'María Lopez'],
  ['123+52@example.org', undefined, undefined],
] as const)(
  'sets a default profile only for a new email invite (%s)',
  async (address, first, last) => {
    const w = setup();
    w.next(
      ok([]),
      created,
      ok([{ ...user, username: address, email: address }]),
      ...empty,
      ok([role]),
    );
    await w.accounts.ensureFor({ ...person, email: address });
    const body = JSON.parse(w.asked.find((r) => r.url === ADMIN + '/users')!.body!);
    expect(body).toMatchObject({
      email: address,
      username: address,
      requiredActions: ['UPDATE_PROFILE'],
    });
    expect(body.firstName).toBe(first);
    expect(body.lastName).toBe(last);
  },
);

it('honours the current method restrictions on both invite creation and link opening', async () => {
  const w = setup();
  const local = { ...person, methods: { emailCode: false, password: true } };
  w.next(ok([]), created, ok([user]), ...empty);
  await w.accounts.ensureFor(local);
  expect(w.asked.at(-1)?.url).toBe(ADMIN + '/users');
  expect(await w.accounts.firstPassword.stateOf(local)).toBe('needs_password');
  const external = { ...person, methods: { emailCode: false, password: false } };
  const before = w.asked.length;
  await w.accounts.ensureFor(external);
  expect(await w.accounts.firstPassword.stateOf(external)).toBe('ready');
  expect(await w.accounts.firstPassword.choose(external, 'unused')).toEqual({
    ok: false,
    refused: 'ready',
  });
  expect(w.asked).toHaveLength(before);
});
it.each([false, true])(
  'refuses an unmarked pending invite with codes only (flag %s)',
  async (on) => {
    const w = setup(on);
    const pending = { ...person, methods: { emailCode: true, password: false } };
    for (let i = 0; i < 2; i++) {
      w.next(ok([user]), ...empty, ...(on ? [ok([])] : []));
    }
    expect(await w.accounts.firstPassword.stateOf(pending)).toBe('none');
    expect(await w.accounts.firstPassword.choose(pending, 'unused')).toEqual({
      ok: false,
      refused: 'none',
    });
    expect(w.asked.some((r) => r.method === 'PUT')).toBe(false);
  },
);
it('only opts in on an explicit true', () => {
  const env = {
    SIGN_IN_ACCOUNTS_URL: SETTINGS.baseUrl,
    SIGN_IN_ACCOUNTS_REALM: 'lms',
    SIGN_IN_ACCOUNTS_CLIENT_ID: 'client',
    SIGN_IN_ACCOUNTS_CLIENT_SECRET: 'test',
  };
  for (const value of [undefined, 'false', 'enabled', 'true']) {
    const result = accountSettings({
      ...env,
      LMS_EMAIL_CODE: 'true',
      LMS_INVITE_EMAIL_CODE: value,
    });
    expect(result.on && Boolean(result.settings.inviteEmailCode)).toBe(value === 'true');
    const disabled = accountSettings({
      ...env,
      LMS_EMAIL_CODE: value,
      LMS_INVITE_EMAIL_CODE: 'true',
    });
    expect(disabled.on && Boolean(disabled.settings.inviteEmailCode)).toBe(value === 'true');
  }
});
it('keeps the create location on real HTTP responses', async () => {
  const http = fetchHttp({
    fetch: async () => new Response(null, { status: 201, headers: { location: created.location } }),
  });
  expect(await http({ url: ADMIN + '/users', method: 'POST' })).toEqual(created);
});
it('marks the exact fresh verified account and directs its invite to sign-in', async () => {
  const w = setup();
  w.next(ok([]), created, ok([user]), ...empty, ok([]), ok([role]), ok(undefined, 204));
  await w.accounts.ensureFor(person);
  expect(w.asked.at(-1)).toMatchObject({
    method: 'POST',
    url: created.location + '/role-mappings/realm',
    body: JSON.stringify([{ id: role.id, name: role.name }]),
  });
  w.next(ok([user]), ...empty, ok([role]), ok([user]), ...empty, ok([role]));
  expect(await w.accounts.firstPassword.stateOf(person)).toBe('ready');
  expect(await w.accounts.firstPassword.choose(person, 'unused')).toEqual({
    ok: false,
    refused: 'ready',
  });
});
it.each([
  ['existing', [ok([user])]],
  ['conflict', [ok([]), ok(undefined, 409)]],
  ['no location', [ok([]), ok(undefined, 201)]],
  ['wrong realm', [ok([]), { ...created, location: ADMIN + '-other/users/new-id' }]],
  ['changed id', [ok([]), created, ok([{ ...user, id: 'another' }])]],
  ['changed address', [ok([]), created, ok([{ ...user, email: 'other@example.org' }])]],
  ['unverified', [ok([]), created, ok([{ ...user, emailVerified: false }])]],
  ['renamed', [ok([]), created, ok([{ ...user, username: 'external' }])]],
  ['already has credentials', [ok([]), created, ok([user]), ok([{ type: 'password' }])]],
  ['disabled', [ok([]), created, ok([{ ...user, enabled: false }])]],
  ['directory', [ok([]), created, ok([{ ...user, federationLink: 'ldap' }])]],
  ['linked', [ok([]), created, ok([user]), ok([]), ok([{ identityProvider: 'sso' }])]],
] as const)('does not grant for %s', async (_, answers) => {
  const w = setup();
  w.next(...answers);
  await w.accounts.ensureFor(person);
  expect(w.asked.some((a) => a.url.includes('role-mappings'))).toBe(false);
});
it('only grants the normal admin MFA role when a second step is required', async () => {
  const w = setup();
  const adminRole = { id: 'admin', name: SETTINGS.adminRole };
  w.next(ok([]), created, ok([user]), ...empty, ok([]), ok([adminRole, role]), ok(undefined, 204));
  await w.accounts.ensureFor({ ...person, secondStep: true });
  expect(w.asked.at(-1)?.body).toBe(JSON.stringify([adminRole]));
});
it('keeps password setup when disabled or MFA is required', async () => {
  for (const on of [true, false]) {
    const w = setup(on);
    w.next(ok([user]), ...empty);
    expect(await w.accounts.firstPassword.stateOf({ ...person, secondStep: on })).toBe(
      'needs_password',
    );
  }
});
it('a failed role grant cannot advertise passwordless readiness', async () => {
  const w = setup();
  w.next(ok([]), created, ok([user]), ...empty, ok([]), ok([role]), ok(undefined, 403));
  await expect(w.accounts.ensureFor(person)).rejects.toMatchObject({ step: 'role', status: 403 });
  w.next(ok([user]), ...empty, ok([]));
  expect(await w.accounts.firstPassword.stateOf(person)).toBe('needs_password');
});
