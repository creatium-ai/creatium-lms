import { type Express } from 'express';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CompanySignInPass,
  ErrorBody,
  InviteOpenResponse,
  InvitePasswordResponse,
  type Role,
} from '@open-lms/contracts';
import {
  anAddress,
  as,
  changeInvite,
  changeUser,
  inviteApp,
  mailTo,
  openInviteWorld,
  tokenIn,
  type InviteWorld,
} from '../../__tests__/invites.js';
import { auditAbout } from '../../__tests__/people.js';
import { loadPrincipal } from '../../auth/principal.js';
import { type LogEntry } from '../../http/request-context.js';
import { type SignInAccounts } from '../../invites/accounts.js';
import { accountsOfOneCompany } from '../../my-lms/shared-accounts.js';
import {
  startFakeKeycloak,
  type FakeKeycloak,
} from '../../sign-in-accounts/__tests__/fake-server.js';
import { fetchHttp } from '../../sign-in-accounts/http.js';
import { keycloakAccounts } from '../../sign-in-accounts/keycloak.js';

const PASSWORD = 'correct horse battery';
const BY_CODE = 'lms-signs-in-by-code';
const INVITED = 'lms-invited';
const READY = [{ path: 'account', message: 'ready' }];

let w: InviteWorld;
let server: FakeKeycloak;
let accounts: SignInAccounts;
let app: Express;
const everything: LogEntry[] = [];
const secrets: string[] = [];

beforeAll(async () => {
  w = await openInviteWorld();
  server = await startFakeKeycloak();
  const all = keycloakAccounts(server.settings, {
    http: fetchHttp(),
    log: (entry) => w.logged.push(entry),
  });
  // As the app does: it decides there whether an emailed code works before the invite is opened.
  accounts = accountsOfOneCompany(() => w.t.db, all);
});

beforeEach(() => {
  vi.stubEnv('REQUIRE_ADMIN_MFA', 'false');
  w.logged.length = 0;
  server.failing = {};
  server.offersCode = true;
  app = inviteApp(w, undefined, { accounts });
});

afterEach(() => {
  vi.unstubAllEnvs();
  everything.push(...w.logged);
});

afterAll(async () => {
  await server.close();
  await w.close();
});

async function invited(role?: Role) {
  const email = anAddress();
  const res = await as(w, w.itAdmin, { accounts })
    .post('/invites')
    .send({ emails: [email], ...(role ? { role } : {}) });
  const personId = (res.body as { results: { personId: string }[] }).results[0].personId;
  const token = tokenIn(mailTo(w, email));
  secrets.push(email, token);
  server.requests.length = 0;
  return { email, personId, token, account: server.userOf(email)! };
}

const open = async (token: string) =>
  InviteOpenResponse.parse((await request(app).get(`/invites/open/${token}`)).body);
const join = (token: string, body: object = {}) =>
  request(app).post(`/invites/open/${token}/password`).send(body);
const errorOf = (body: unknown) => ErrorBody.parse(body).error;
/** Whose pass it is. Its mark is checked where passes are made. */
const passFor = (body: unknown) => {
  const pass = CompanySignInPass.parse(InvitePasswordResponse.parse(body).signInPass);
  secrets.push(pass);
  return Buffer.from(pass.split('.')[0], 'base64url').toString();
};
const nameOf = async (email: string) =>
  (
    await loadPrincipal(
      w.t.db,
      { subject: `subject-${crypto.randomUUID()}`, email, emailVerified: true },
      () => undefined,
    )
  ).displayName;

describe('joining through an invite link, in one step', () => {
  it.each([
    ['a learner', undefined, '/'],
    ['an admin', 'admin', '/admin'],
  ] as const)('lets %s in with a name and a password', async (_who, role, landing) => {
    const first = await invited(role);
    expect(await open(first.token)).toMatchObject({
      landing,
      account: 'needs_password',
      asksName: true,
      passwordOptional: true,
    });

    const res = await join(first.token, { name: 'Asha Rao Iyer', password: PASSWORD });

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(passFor(res.body)).toBe(first.account.id);
    expect(first.account).toMatchObject({
      firstName: 'Asha',
      lastName: 'Rao Iyer',
      requiredActions: [],
      emailVerified: true,
      credentials: [{ type: 'password', value: PASSWORD, temporary: false }],
    });
    expect(await nameOf(first.email)).toBe('Asha Rao Iyer');
  });

  it('lets someone in who skips the password: from then on a code signs them in', async () => {
    const first = await invited();

    const res = await join(first.token, { name: 'Asha Rao' });

    expect(res.status).toBe(200);
    expect(passFor(res.body)).toBe(first.account.id);
    expect(first.account.credentials).toEqual([]);
    expect(first.account.roles).toContain(BY_CODE);
    expect((await open(first.token)).account).toBe('ready');
  });

  it('asks for a password where no code can be emailed', async () => {
    server.offersCode = false;
    const first = await invited();
    expect((await open(first.token)).passwordOptional).toBe(false);

    const res = await join(first.token, { name: 'Asha Rao' });

    expect(res.status).toBe(400);
    expect(errorOf(res.body).details?.[0].path).toBe('body.password');
    expect(first.account.roles).not.toContain(BY_CODE);
    expect((await join(first.token, { password: PASSWORD })).status).toBe(200);
  });
});

describe('an invited person who goes to the sign-in page first', () => {
  it('may use an emailed code at once, and their invite still works', async () => {
    const first = await invited();
    expect(first.account.roles).toContain(INVITED);
    expect(first.account.roles).not.toContain(BY_CODE);
    expect((await open(first.token)).account).toBe('needs_password');
    expect((await join(first.token, { password: PASSWORD })).status).toBe(200);
  });

  it('keeps the account they came into: the link sets no password on it any more', async () => {
    const first = await invited();
    // What the sign-in server does once the emailed code was right.
    first.account.roles = ['default-roles-lms', BY_CODE];

    expect((await open(first.token)).account).toBe('ready');
    const res = await join(first.token, { password: PASSWORD });

    expect(res.status).toBe(409);
    expect(first.account.credentials).toEqual([]);
  });

  it('gets the invite all the same when the sign-in server lacks the role', async () => {
    const all = server.roles;
    server.roles = all.filter((role) => role.name !== INVITED);
    const first = await invited();
    server.roles = all;

    expect(first.account.roles).not.toContain(INVITED);
    expect(w.logged.map((line) => line.msg)).toContain('invite account code failed');
    expect((await join(first.token, { password: PASSWORD })).status).toBe(200);
  });
});

describe('the mail to someone who can sign in already', () => {
  const START = 'Add your name and you can start.';

  it('has no account to make in it, and the inviter is not told', async () => {
    const first = await invited();
    expect(mailTo(w, first.email)?.text).toContain(START);
    await join(first.token, { password: PASSWORD });
    await changeInvite(w, first.personId, { lastSentAt: new Date(Date.now() - 3_600_000) });

    const res = await as(w, w.itAdmin, { accounts }).post(
      `/people/${first.personId}/invite/resend`,
    );

    expect(res.status).toBe(200);
    const mail = mailTo(w, first.email)?.text;
    expect(mail).not.toContain(START);
    expect(mail).toContain('Open the LMS:');
    secrets.push(tokenIn(mailTo(w, first.email)));
    expect(JSON.stringify([res.body, w.logged])).not.toMatch(/hasAccount|\bready\b/);
  });

  it('is the usual one when the sign-in server cannot say', async () => {
    const first = await invited();
    await join(first.token, { password: PASSWORD });
    await changeInvite(w, first.personId, { lastSentAt: new Date(Date.now() - 3_600_000) });
    server.failing = { status: 500 };

    await as(w, w.itAdmin, { accounts }).post(`/people/${first.personId}/invite/resend`);

    expect(mailTo(w, first.email)?.text).toContain(START);
  });
});

describe('the name of a person who joins', () => {
  it('is not asked for when the LMS has it, and one that is sent changes nothing', async () => {
    const first = await invited();
    await changeUser(w, first.personId, { displayName: 'Asha Rao' });
    expect((await open(first.token)).asksName).toBe(false);

    await join(first.token, { name: 'Somebody Else' });

    expect(first.account).toMatchObject({
      firstName: 'Asha',
      lastName: 'Rao',
      requiredActions: [],
    });
    expect(await nameOf(first.email)).toBe('Asha Rao');
  });

  it('is kept as typed in the LMS, and without what the sign-in server refuses there', async () => {
    const first = await invited();

    await join(first.token, { name: 'Asha (Ash) Rao' });

    expect(first.account).toMatchObject({ firstName: 'Asha', lastName: 'Ash Rao' });
    expect(await nameOf(first.email)).toBe('Asha (Ash) Rao');
  });

  it('may be one word: the page that asks for a last name never comes', async () => {
    const first = await invited();

    await join(first.token, { name: 'Asha' });

    expect(first.account).toMatchObject({ firstName: 'Asha', lastName: '-', requiredActions: [] });
    expect(await nameOf(first.email)).toBe('Asha');
  });

  it('gives no way in when it cannot be saved, and works when tried again', async () => {
    const first = await invited();
    server.failing = { changeStatus: 500 };

    const down = await join(first.token, { name: 'Asha', password: PASSWORD });
    server.failing = {};

    expect(down.status).toBe(503);
    expect(first.account.credentials).toEqual([]);
    expect((await join(first.token, { name: 'Asha', password: PASSWORD })).status).toBe(200);
  });
});

describe('what the audit log has of a first password', () => {
  const recorded = async (personId: string) =>
    (await auditAbout(w.t, personId)).filter(({ action }) => action.startsWith('person.password'));

  it('is that the person created it, once', async () => {
    const first = await invited();
    await join(first.token, { password: PASSWORD });
    await join(first.token, { password: PASSWORD });

    expect(await recorded(first.personId)).toEqual([
      {
        action: 'person.password_created',
        actorType: 'person',
        actorId: first.personId,
        details: {},
        requestId: null,
      },
    ]);
  });

  it('is nothing for who skips it', async () => {
    const first = await invited();
    expect((await join(first.token)).status).toBe(200);
    expect(await recorded(first.personId)).toEqual([]);
  });

  it('is nothing when none was set: refused by the rules, or the server gave no answer', async () => {
    const first = await invited();
    server.rules.minLength = 100;
    const refused = await join(first.token, { password: PASSWORD });
    server.rules.minLength = 0;
    server.failing = { changeStatus: 500 };
    const down = await join(first.token, { name: 'Asha', password: PASSWORD });
    server.failing = {};

    expect([refused.status, down.status]).toEqual([400, 503]);
    expect(await recorded(first.personId)).toEqual([]);

    await join(first.token, { password: PASSWORD });
    expect(await recorded(first.personId)).toHaveLength(1);
  });
});

describe('what an invite link never opens', () => {
  it('gives one pass: a second try gets none, with a password or without', async () => {
    const first = await invited();
    await join(first.token);

    for (const body of [{}, { password: PASSWORD }]) {
      const again = await join(first.token, body);
      expect(again.status).toBe(409);
      expect(errorOf(again.body).details).toEqual(READY);
      expect(again.text).not.toContain('signInPass');
    }
    expect(first.account.credentials).toEqual([]);
  });

  it.each([
    ['signs in through a company sign-in service', { links: [{ identityProvider: 'company' }] }],
    ['comes from a directory', { federationLink: 'directory-1' }],
    [
      'has a password already',
      { credentials: [{ type: 'password', value: 'theirs', temporary: false }] },
    ],
  ])('leaves an account alone that %s', async (_what, tied) => {
    const first = await invited();
    Object.assign(first.account, tied);
    const before = structuredClone(first.account);

    const skipped = await join(first.token, { name: 'Asha Rao' });
    const chosen = await join(first.token, { name: 'Asha Rao', password: PASSWORD });

    expect([skipped.status, chosen.status]).toEqual([409, 409]);
    expect(errorOf(skipped.body).details).toEqual(READY);
    expect(skipped.text + chosen.text).not.toContain('signInPass');
    expect(first.account).toEqual(before);
    const opened = await open(first.token);
    expect(opened.account).toBe('ready');
    expect(opened).not.toHaveProperty('asksName');
  });

  it('gives nothing for a link that ran out, or one that was used', async () => {
    const [old, used] = [await invited(), await invited()];
    await changeInvite(w, old.personId, { expiresAt: new Date(Date.now() - 1000) });
    await nameOf(used.email);

    for (const { token, account } of [old, used]) {
      const res = await join(token, { password: PASSWORD });
      expect(res.status).toBe(404);
      expect(res.text).not.toContain('signInPass');
      expect(account.credentials).toEqual([]);
      expect(account.roles).not.toContain(BY_CODE);
    }
  });
});

// The sign-in server asks an account with its admin role for a one-time code, after a pass as
// after a password. So nobody gets a pass before their account has that role.
describe('joining where admins need two-step sign-in', () => {
  beforeEach(() => vi.stubEnv('REQUIRE_ADMIN_MFA', 'true'));

  it.each([
    ['with a password', { password: PASSWORD }],
    ['without one', {}],
  ])('has the role on the account before the way in, %s', async (_what, body) => {
    server.failing = { roleStatus: 500 };
    const first = await invited('admin');
    expect(first.account.roles).not.toContain('lms-admin');
    // By email alone they would come in without the second step.
    expect(first.account.roles).not.toContain(INVITED);

    const down = await join(first.token, body);

    expect(down.status).toBe(503);
    expect(down.text).not.toContain('signInPass');
    expect(first.account.credentials).toEqual([]);
    expect(first.account.roles).not.toContain(BY_CODE);

    server.failing = {};
    const res = await join(first.token, body);

    expect(passFor(res.body)).toBe(first.account.id);
    expect(first.account.roles).toContain('lms-admin');
  });
});

it('wrote no address, link, name, password or pass to the log in any test above', () => {
  const written = JSON.stringify(everything);

  expect(everything.map((line) => line.msg)).toEqual(
    expect.arrayContaining(['invite joined by code', 'invite password set']),
  );
  expect(secrets.length).toBeGreaterThan(20);
  for (const secret of [...secrets, PASSWORD, 'Asha', server.settings.clientSecret]) {
    expect(written).not.toContain(secret);
  }
});
