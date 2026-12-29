import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { InvitesResponse } from '@open-lms/contracts';
import {
  aMinuteLater,
  anAddress,
  inviteApp,
  mailTo,
  openInviteWorld,
  tokenIn,
  type InviteWorld,
} from '../../__tests__/invites.js';
import { localRequest } from '../../__tests__/local-request.js';
import { personRow } from '../../__tests__/people.js';
import { noAccounts, type SignInAccounts } from '../../invites/accounts.js';

let w: InviteWorld;
beforeAll(async () => {
  w = await openInviteWorld();
});
afterAll(() => w.close());
afterEach(() => vi.unstubAllEnvs());

const waiting = {
  stateOf: async () => 'needs_password' as const,
  choose: async () => ({ ok: true }) as const,
};

async function send(emails: string[], accounts?: SignInAccounts) {
  const app = inviteApp(w, w.admin, accounts ? { accounts } : {});
  const result = await localRequest(app, 'post', '/invites', { emails });
  expect(result.status).toBe(200);
  const answer = InvitesResponse.parse(result.body);
  expect(result.body).toEqual(answer);
  return answer.results;
}

async function invitation(accounts: Partial<SignInAccounts>) {
  const email = anAddress();
  const [{ personId }] = await send([email]);
  const app = inviteApp(w, undefined, {
    accounts: { ...noAccounts, firstPassword: waiting, ...accounts },
  });
  const path = '/invites/open/' + tokenIn(mailTo(w, email));
  return {
    personId: personId!,
    open: () => localRequest(app, 'get', path),
    join: (body: object) => localRequest(app, 'post', path + '/password', body),
  };
}

it('leaves the automatic mail flag off an invite sent by an admin', async () => {
  const email = anAddress();
  await send([email]);
  expect(mailTo(w, email)!.automatic).toBeUndefined();
});

it('sends setup instructions only to the batch recipients who need them', async () => {
  const ready = anAddress();
  const fresh = anAddress();
  const results = await send([fresh, ready], {
    ...noAccounts,
    firstPassword: {
      ...waiting,
      stateOf: async ({ email }) => (email === ready ? 'ready' : 'needs_password'),
    },
  });

  const start = 'Add your name and you can start.';
  expect(mailTo(w, fresh)?.text).toContain(start);
  expect(mailTo(w, ready)?.text).toContain('Open the LMS:');
  expect(mailTo(w, ready)?.text).not.toContain(start);
  expect(results).toEqual(
    [fresh, ready].map((email) => ({
      email,
      outcome: 'invited',
      mail: 'sent',
      personId: expect.any(String),
    })),
  );
});

it('withholds the replacement link when public sign-up is on and delivery is uncertain', async () => {
  vi.stubEnv('COMPANY_SIGN_UP', 'true');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  const [{ personId }] = await send([anAddress()]);
  await aMinuteLater(w, personId!);
  const app = inviteApp(w, w.admin, {
    mailer: {
      configured: true,
      send: async () => ({ outcome: 'failed', reason: 'TIMEOUT', unsure: true }),
    },
  });

  const result = await localRequest(app, 'post', `/people/${personId}/invite/resend`);
  expect(result).toMatchObject({ status: 200, body: { mail: 'failed', unsure: true } });
  expect(result.body).not.toHaveProperty('link');
});

it('keeps the saved name and reports a ready account when the sign-in pass fails', async () => {
  const invite = await invitation({
    join: async () => ({
      ok: true,
      issueSignInPass: () => {
        throw new Error('issuer unavailable');
      },
    }),
  });
  const result = await invite.join({ name: 'Lee Park', password: 'a long enough password' });
  expect(result.status).toBe(200);
  expect(result.body).toEqual({ account: 'ready' });
  expect((await personRow(w.t, invite.personId))?.displayName).toBe('Lee Park');
});

it('stops a passwordless join when emailed codes are turned off after opening', async () => {
  let offered = true;
  const joined: string[] = [];
  const invite = await invitation({
    byCode: { offered: async () => offered, open: waiting.choose },
    join: async ({ email }) => {
      joined.push(email);
      return { ok: true };
    },
  });
  expect((await invite.open()).body).toMatchObject({ passwordOptional: true });
  offered = false;
  expect(await invite.join({})).toMatchObject({
    status: 400,
    body: { error: { details: [{ path: 'body.password' }] } },
  });
  expect(joined).toEqual([]);
});

it('allows a password on the same link while code availability cannot be checked', async () => {
  const invite = await invitation({
    byCode: {
      offered: async () => {
        throw new Error('offline');
      },
      open: waiting.choose,
    },
    join: waiting.choose,
  });
  expect(await invite.join({})).toMatchObject({
    status: 503,
    body: { error: { code: 'auth_unavailable' } },
  });
  expect(await invite.join({ password: 'a long enough password' })).toMatchObject({
    status: 200,
    body: { account: 'ready' },
  });
});
