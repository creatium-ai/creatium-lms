import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AccountsFault } from '../fault.js';
import { fetchHttp } from '../http.js';
import { keycloakAccounts } from '../keycloak.js';
import { startFakeKeycloak, type FakeKeycloak, type FakeUser } from './fake-server.js';

const MARK = 'lms-signs-in-by-code';
const password = { type: 'password', value: 'old', temporary: false };
const otp = { type: 'otp', value: 's', temporary: false, id: 'otp-1', createdDate: 1_700_000 };
let server: FakeKeycloak;

beforeAll(async () => {
  server = await startFakeKeycloak();
});
afterAll(() => server.close());
beforeEach(() => {
  server.users.length = 0;
  server.requests.length = 0;
  server.failing = {};
  server.rules.minLength = 0;
});

const own = () =>
  keycloakAccounts(server.settings, { http: fetchHttp(), log: () => undefined }).own!;

function person(facts: Partial<FakeUser> = {}): FakeUser {
  const user = {
    id: crypto.randomUUID(),
    username: 'sam',
    email: 'sam@example.test',
    emailVerified: true,
    enabled: true,
    credentials: [],
    links: [],
    roles: [],
    ...facts,
  };
  server.users.push(user);
  return user;
}

describe('who else can sign an account in', () => {
  it.each([
    ['nobody', {}, []],
    ['a service', { links: [{ identityProvider: 'north-sso' }] }, ['north-sso']],
    ['a directory', { federationLink: 'd-1' }, ['directory:d-1']],
    [
      'both',
      { links: [{ identityProvider: 'north-sso' }], federationLink: 'd-1' },
      ['north-sso', 'directory:d-1'],
    ],
  ])('says %s', async (_case, facts, tied) => {
    expect(await own().tiedTo(person(facts).id)).toEqual(tied);
  });

  it('knows no account that is not there, and never guesses when it cannot read', async () => {
    expect(await own().tiedTo(crypto.randomUUID())).toBeUndefined();
    const { id } = person();
    server.failing.linksStatus = 500;
    await expect(own().tiedTo(id)).rejects.toBeInstanceOf(AccountsFault);
  });
});

describe('a person’s own account', () => {
  it.each([
    ['with a password', { credentials: [password] }, { password: true, managedHere: true }],
    ['marked, without one', { roles: [MARK] }, { password: false, managedHere: true }],
    ['without one or the mark', {}, { password: false, managedHere: false }],
    [
      'with an authenticator',
      { credentials: [password, otp] },
      { password: true, managedHere: true, twoStepSince: 1_700_000 },
    ],
    [
      'a school signs in too',
      { credentials: [password], links: [{ identityProvider: 'school' }] },
      { password: true, managedHere: false },
    ],
    [
      'kept by a directory',
      { credentials: [password], federationLink: 'ldap' },
      { password: true, managedHere: false },
    ],
  ])('is read when %s', async (_what, facts, seen) => {
    expect(await own().look(person(facts).id)).toEqual(seen);
  });

  it('is nobody’s when this server has no such id, and unknown when it does not answer', async () => {
    expect(await own().look('not-here')).toBeUndefined();
    server.failing = { status: 500 };
    await expect(own().look(person().id)).rejects.toBeInstanceOf(AccountsFault);
  });

  it('never repeats a password that a rule quotes', async () => {
    server.rules.minLength = 12;
    const { id } = person();
    expect(await own().setPassword(id, 'ten')).toEqual({
      ok: false,
      rule: 'Invalid password: minimum length 12.',
    });
    expect(await own().setPassword(id, '12')).toEqual({ ok: false, rule: undefined });
  });

  it('takes the admin role off before the authenticator, and nothing else', async () => {
    const user = person({ credentials: [password, otp], roles: ['lms-admin', MARK] });
    await own().turnOffTwoStep(user.id);
    expect(user).toMatchObject({ credentials: [password], roles: [MARK] });
    expect(server.requests.filter((asked) => asked.startsWith('DELETE'))).toEqual([
      `DELETE /admin/realms/lms/users/${user.id}/role-mappings/realm`,
      `DELETE /admin/realms/lms/users/${user.id}/credentials/otp-1`,
    ]);
  });
});
