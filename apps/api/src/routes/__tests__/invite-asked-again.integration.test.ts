import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { InvitesResponse, type InviteResult } from '@open-lms/contracts';
import { seedPerson } from '@open-lms/db/testing';
import {
  anAddress,
  as,
  changeInvite,
  inviteRows,
  openInviteWorld,
  type InviteWorld,
} from '../../__tests__/invites.js';
import { newLinkSecret } from '../../invites/link.js';
import { fakeMailer, type FakeMailer } from '../../mail/mailer.js';

let w: InviteWorld;

beforeAll(async () => {
  w = await openInviteWorld();
});
beforeEach(() => {
  w.logged.length = 0;
});
afterAll(() => w.close());

const AT_ONCE = 5;
const idOf = async (email: string): Promise<string> => {
  const { rows } = await w.t.db.$client.query<{ id: string }>(
    'select id from users where email = $1',
    [email],
  );
  return rows[0].id;
};

/**
 * Invites as many people as are mailed at once, and two more. Something happens to the first of
 * those two while the mails before theirs are on their way.
 */
async function inviteWhile(happens: (personId: string) => Promise<unknown>) {
  const emails = Array.from({ length: AT_ONCE + 2 }, () => anAddress());
  const late = emails[AT_ONCE];
  const kept: FakeMailer = fakeMailer();
  let once: Promise<unknown> | undefined;
  const mailer = {
    ...kept,
    send: async (message: Parameters<FakeMailer['send']>[0]) => {
      once ??= idOf(late).then(happens);
      await once;
      return kept.send(message);
    },
  };
  const res = await as(w, w.admin, { mailer }).post('/invites').send({ emails });
  const { results } = InvitesResponse.parse(res.body);
  const of = (email: string) => results.find((result) => result.email === email) as InviteResult;
  return { emails, late, mailed: kept.sent.map(({ to }) => to), of };
}

const leftOut = (personId?: string) =>
  w.logged.filter((line) => line.msg === 'invite mail left out' && line.personId === personId);

describe('a list of invites, while one of them changes', () => {
  it('does not mail an invite that was canceled meanwhile, and goes on to the next', async () => {
    const { emails, late, mailed, of } = await inviteWhile((id) =>
      as(w).post(`/people/${id}/invite/cancel`).expect(200),
    );

    expect([...mailed].sort()).toEqual(emails.filter((email) => email !== late).sort());
    expect(of(late)).toMatchObject({ outcome: 'invited', mail: 'failed' });
    expect(of(late)).not.toHaveProperty('link');
    expect(of(emails[AT_ONCE + 1])).toMatchObject({ mail: 'sent' });
    expect(leftOut(of(late).personId)).toHaveLength(1);
  });

  it('does not mail an old link after a new one was made', async () => {
    const { late, mailed, of } = await inviteWhile((id) =>
      changeInvite(w, id, { tokenHash: newLinkSecret().hash, lastMailOutcome: 'sent' }),
    );

    expect(mailed).not.toContain(late);
    expect(of(late)).not.toHaveProperty('link');
    const [row] = await inviteRows(w, of(late).personId ?? '');
    expect(row.lastMailOutcome).toBe('sent');
  });

  it('does not mail an address that was put right meanwhile', async () => {
    const { late, mailed } = await inviteWhile((id) =>
      as(w).patch(`/people/${id}`).send({ email: anAddress() }).expect(200),
    );

    expect(mailed).not.toContain(late);
  });

  it('mails everyone when nothing changes', async () => {
    const { emails, mailed } = await inviteWhile(() => Promise.resolve());

    expect([...mailed].sort()).toEqual([...emails].sort());
  });
});

describe('an invite sent again', () => {
  it('is not mailed when it was canceled while the account was made', async () => {
    const personId = await seedPerson(w.t.db, w.org);
    const accounts = {
      ensureFor: async () => {
        await as(w).post(`/people/${personId}/invite/cancel`).expect(200);
      },
    };
    const before = w.mailer.sent.length;

    const res = await as(w, w.admin, { accounts }).post(`/people/${personId}/invite/resend`);

    expect(w.mailer.sent).toHaveLength(before);
    expect(res.body).toMatchObject({ mail: 'failed' });
    expect(res.body).not.toHaveProperty('link');
  });
});
