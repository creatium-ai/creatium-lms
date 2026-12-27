import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import {
  authenticator,
  BY_CODE,
  kitOf,
  openGoogleWorld,
  password,
  PATH,
  somebody,
  type GoogleWorld,
  type Kit,
} from './world.js';
import { FAKE_CLIENT } from './fake-google.js';

let w: GoogleWorld;
let k: Kit;
beforeAll(async () => {
  w = await openGoogleWorld();
  k = kitOf(w);
});
afterAll(() => w.close());
afterEach(() => {
  w.keycloak.failing = {};
  w.google.failing = undefined;
});

const writes = () =>
  w.keycloak.requests.filter((asked) => !asked.startsWith('GET') && !asked.endsWith('/token'));

describe('signing in with Google', () => {
  it('tells a page the client id, and nobody the secret', async () => {
    const { status, body } = await w.get(PATH);
    expect(status).toBe(200);
    expect(body).toEqual({
      clientId: FAKE_CLIENT.id,
      authorizeUrl: `${w.google.origin}/authorize`,
    });
  });

  it.each([
    ['a password', {}],
    ['emailed codes only', { credentials: [], roles: [BY_CODE] }],
    ['an authenticator', { credentials: [password, authenticator], roles: ['lms-admin'] }],
  ])('opens the account that is there, with %s, and changes nothing', async (_with, facts) => {
    const who = somebody();
    const { id } = k.account(who.email, facts);
    await k.company(who.email, { externalId: id });
    const users = structuredClone(w.keycloak.users);
    w.keycloak.requests.length = 0;

    const answer = await k.press({ ...who, email: who.email.toUpperCase() });

    expect(answer).toMatchObject({ kind: 'sign_in', email: who.email });
    expect(k.opens(answer)).toBe(id);
    expect(w.keycloak.users).toEqual(users);
    expect(writes()).toEqual([]);
    const [link, ...more] = await k.links(who.sub);
    expect(more).toEqual([]);
    expect(link).toMatchObject({ subject: id });
    expect(JSON.stringify(link)).not.toContain(who.email);
    const said = JSON.stringify(w.logs.lines());
    for (const secret of [who.email, FAKE_CLIENT.secret, 'one-time', w.google.origin]) {
      expect(said).not.toContain(secret);
    }
  });

  it('still opens it once the address at Google has changed', async () => {
    const who = somebody();
    const { id } = k.account(who.email);
    await k.press(who);
    const answer = await k.press({ sub: who.sub, email: 'married@example.test' });
    expect(k.opens(answer)).toBe(id);
    expect(answer).toMatchObject({ email: who.email });
  });

  it('gives an address that has a new owner no way into the old account', async () => {
    const who = somebody();
    k.account(who.email);
    await k.press(who);
    expect(await k.press({ ...somebody(), email: who.email })).toEqual({
      kind: 'code',
      email: who.email,
    });
  });

  it('forgets a link once the account has another address', async () => {
    const who = somebody();
    const user = k.account(who.email);
    await k.press(who);
    user.email = `new-${who.email}`;
    expect(await k.press(who)).toEqual({ kind: 'no_account' });
    expect(await k.links(who.sub)).toEqual([]);
    // The new owner of the account ties their own Google account to it.
    const next = { sub: somebody().sub, email: user.email };
    expect(k.opens(await k.press(next))).toBe(user.id);
  });

  it('ends a link when the account gets a newer password', async () => {
    const [who, other] = [somebody(), somebody()];
    const user = k.account(who.email);
    await k.press(who);
    const newer = () => (user.credentials = [{ ...password, createdDate: Date.now() + 1000 }]);

    newer();
    expect(await k.press({ ...who, email: other.email })).toEqual({ kind: 'no_account' });
    expect(await k.links(who.sub)).toEqual([]);

    user.credentials = [password];
    await k.press(who);
    newer();
    expect(k.opens(await k.press({ ...who, sub: other.sub }))).toBe(user.id);
    expect(await k.links(who.sub)).toEqual([]);
  });

  it('forgets a link whose account is gone, and makes no other', async () => {
    const who = somebody();
    const user = k.account(who.email);
    await k.press(who);
    w.keycloak.users.splice(w.keycloak.users.indexOf(user), 1);
    expect(await k.press(who)).toEqual({ kind: 'no_account' });
    expect(w.keycloak.userOf(who.email)).toBeUndefined();
  });

  it('asks for a code where Google does not run the mailbox, whoever it is', async () => {
    const known = `kim-${crypto.randomUUID()}@example.test`;
    k.account(known);
    for (const email of [known, 'nobody@example.test']) {
      const { sub } = somebody();
      expect(await k.press({ sub, email })).toEqual({ kind: 'code', email });
      expect(await k.links(sub)).toEqual([]);
    }
  });

  it('asks for a code for an account whose address nobody proved', async () => {
    const who = somebody();
    k.account(who.email, { emailVerified: false });
    expect(await k.press(who)).toEqual({ kind: 'code', email: who.email });
    expect(await k.links(who.sub)).toEqual([]);
  });

  it('gives no pass to an admin who still needs an authenticator', async () => {
    const who = somebody();
    const { id } = k.account(who.email, { roles: ['lms-admin'] });
    vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
    expect(await k.press(who)).toEqual({ kind: 'code', email: who.email });
    expect(await k.links(who.sub)).toEqual([]);
    // Where the install asks nobody for one, there is nothing to miss.
    vi.stubEnv('REQUIRE_ADMIN_MFA', 'false');
    expect(k.opens(await k.press(who))).toBe(id);
  });

  it('treats an alias as another address', async () => {
    const who = somebody();
    k.account(who.email);
    const email = who.email.replace('@', '+work@');
    expect(await k.press({ sub: who.sub, email })).toEqual({ kind: 'no_account' });
  });

  it('makes no account and no person for a stranger', async () => {
    const who = somebody();
    expect(await k.press(who)).toEqual({ kind: 'no_account' });
    expect(w.keycloak.userOf(who.email)).toBeUndefined();
    expect(await k.peopleWith(who.email)).toEqual([]);
  });
});

describe('a company with a sign-in of its own', () => {
  it.each([
    ['is linked to it', { links: [{ identityProvider: 'company' }] }],
    ['comes from a directory', { federationLink: 'ldap-1' }],
    ['is turned off', { enabled: false }],
  ])('keeps an account that %s', async (_why, facts) => {
    const who = somebody();
    k.account(who.email, facts);
    expect(await k.press(who)).toEqual({ kind: 'refused' });
    expect(await k.links(who.sub)).toEqual([]);
  });

  it('keeps everybody in it, by account and by address', async () => {
    const who = somebody();
    const { id } = k.account(who.email);
    await k.signsInItself(await k.company(`work-${who.email}`, { externalId: id }));
    expect(await k.press(who)).toEqual({ kind: 'refused' });

    const other = somebody();
    k.account(other.email);
    await k.signsInItself(await k.company(other.email));
    expect(await k.press(other)).toEqual({ kind: 'refused' });
    expect(await k.press(other, { signUp: true })).toEqual({ kind: 'refused' });
  });

  it('keeps an account it signed in before', async () => {
    const who = somebody();
    const { id } = k.account(who.email);
    await w.t.db.insert(schema.vouchedAccounts).values({ subject: id, alias: 'school' });
    expect(await k.press(who)).toEqual({ kind: 'refused' });
  });

  it('has no say over somebody who never came in there', async () => {
    const who = somebody();
    const { id } = k.account(who.email);
    await k.company(who.email, { externalId: id });
    const { organisationId } = await k.invite(who.email);
    await k.signsInItself(organisationId);
    expect(k.opens(await k.press(who))).toBe(id);
    expect(k.opens(await k.press(who, { signUp: true }))).toBe(id);
  });

  it('is not entered by the first sign-in of an account that waits for it', async () => {
    const who = somebody();
    k.account(who.email);
    const { organisationId } = await k.invite(who.email);
    await k.signsInItself(organisationId);
    expect(await k.press(who)).toEqual({ kind: 'refused' });
  });

  it('ends what Google opened before, from the day it is set up', async () => {
    const who = somebody();
    const { id } = k.account(who.email);
    const company = await k.company(who.email, { externalId: id });
    expect((await k.press(who)).kind).toBe('sign_in');
    await k.signsInItself(company);
    expect(await k.press(who)).toEqual({ kind: 'refused' });
  });
});

describe('when something is wrong', () => {
  it('is not there at all while Google is not set up', async () => {
    vi.stubEnv('GOOGLE_CLIENT_SECRET', '');
    w.restart();
    expect((await w.get(PATH)).status).toBe(404);
    expect((await k.pressFor(somebody())).status).toBe(404);
    expect(JSON.stringify(w.logs.lines())).toContain('GOOGLE_CLIENT_SECRET is not set');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', FAKE_CLIENT.secret);
    w.restart();
  });

  it('says that sign-in is not available, and makes nothing up', async () => {
    const who = somebody();
    k.account(who.email);
    w.google.failing = 503;
    expect((await k.pressFor(who)).status).toBe(503);
    w.google.failing = undefined;
    w.keycloak.failing = { status: 500 };
    expect((await k.pressFor(who)).status).toBe(503);
    expect(await k.links(who.sub)).toEqual([]);
  });

  it('stops answering one account that tries over and over, and nobody else', async () => {
    w.restart();
    const who = somebody();
    for (let tries = 0; tries < 20; tries++) {
      expect((await k.pressFor(who)).status).toBe(200);
    }
    expect((await k.pressFor(who)).status).toBe(429);
    // A whole school comes from the same address.
    w.google.failing = 400;
    for (let person = 0; person < 80; person++) {
      expect((await k.pressFor(somebody())).status).toBe(400);
    }
    w.google.failing = undefined;
    expect((await k.pressFor(somebody())).status).toBe(200);
    w.restart();
  });
});
