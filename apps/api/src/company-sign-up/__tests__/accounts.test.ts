import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, reasonOf } from '../../errors.js';
import { type LogEntry } from '../../http/request-context.js';
import {
  ADMIN,
  fakeHttp,
  ok,
  SETTINGS,
  tokenAnswer,
} from '../../sign-in-accounts/__tests__/fake-http.js';
import { keycloakAccounts } from '../../sign-in-accounts/keycloak.js';
import { provisionAdmin } from '../accounts.js';

const person = { personId: 'person-1', organisationId: 'org-1', email: 'sam@example.org' };
const account = { id: 'user-1', email: person.email };
const found = ok([account]);
const waiting = [found, ok([]), ok([])];
const credential = ok([{ type: 'password' }]);
const password = 'a sample passphrase';

function server(...answers: Parameters<typeof fakeHttp>) {
  const fake = fakeHttp(tokenAnswer(), ...answers);
  const log: LogEntry[] = [];
  const accounts = keycloakAccounts(SETTINGS, { http: fake.http, log: (entry) => log.push(entry) });
  const writes = () =>
    fake.asked
      .filter(({ method, url }) => url.startsWith(ADMIN) && method !== 'GET')
      .map(({ method, url }) => `${method} ${url}`);
  return { accounts, log, writes };
}

afterEach(() => vi.unstubAllEnvs());

describe('the sign-in account of a new company admin', () => {
  it.each([
    ['has a credential', [found, credential]],
    ['comes from a directory', [ok([{ ...account, federationLink: 'directory' }])]],
    ['is linked to a provider', [found, ok([]), ok([{ identityProvider: 'school' }])]],
    ['gained a credential before the password was set', [...waiting, found, credential]],
  ])(
    'gives the same code refusal and writes nothing when the account %s',
    async (_why, answers) => {
      vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
      const { accounts, writes } = server(...answers);
      await expect(provisionAdmin(accounts, person, password)).rejects.toMatchObject({
        code: 'validation_failed',
        details: [{ path: 'body.code' }],
      });
      expect(writes()).toEqual([]);
    },
  );

  it('allows another try when the account disappears before the password is set', async () => {
    const { accounts, writes } = server(...waiting, ok([]));
    await expect(provisionAdmin(accounts, person, password)).rejects.toMatchObject({
      code: 'auth_unavailable',
    });
    expect(writes()).toEqual([]);
  });

  it('retries a refused password on the same account without repeating it in errors or logs', async () => {
    vi.stubEnv('REQUIRE_ADMIN_MFA', 'false');
    const { accounts, log, writes } = server(
      ok([]),
      ok([]),
      ok(undefined, 201),
      ...waiting,
      ok({ errorMessage: `Refused: ${password}` }, 400),
      ...waiting,
      ...waiting,
      ok(undefined, 204),
    );
    const error = await provisionAdmin(accounts, person, password).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      code: 'validation_failed',
      details: [{ path: 'body.password' }],
    });
    expect(reasonOf(error)).not.toContain(password);
    expect(JSON.stringify(error)).not.toContain(password);

    await provisionAdmin(accounts, person, 'another sample passphrase');
    const set = `PUT ${ADMIN}/users/user-1/reset-password`;
    expect(writes()).toEqual([`POST ${ADMIN}/users`, set, set]);
    expect(JSON.stringify(log)).not.toContain('sample passphrase');
  });
});

it('tells an existing way in from a missing or unclaimed account without writing to any of them', async () => {
  const { accounts, writes } = server(ok([]), ...waiting, found, credential);
  expect(await accounts.canSignIn(person.email)).toBe(false);
  expect(await accounts.canSignIn(person.email)).toBe(false);
  expect(await accounts.canSignIn(person.email)).toBe(true);
  expect(writes()).toEqual([]);
});

it('recognises a completed password write when its reply was lost, without a second write', async () => {
  vi.stubEnv('REQUIRE_ADMIN_MFA', 'false');
  const { accounts, writes } = server(
    ...waiting,
    ...waiting,
    new Error('lost reply'),
    found,
    credential,
  );
  await expect(provisionAdmin(accounts, person, password)).resolves.toBeUndefined();
  expect(writes()).toEqual([`PUT ${ADMIN}/users/user-1/reset-password`]);
});
