import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { inArray, sql } from 'drizzle-orm';
import { InvitesResponse, Person } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { anAddress, as, openInviteWorld, type InviteWorld } from '../../__tests__/invites.js';
import { type Mailer, type MailResult } from '../../mail/mailer.js';

const MINUTE = sql`interval '1 minute'`;
/** Longer than any test, so that nothing of the list ends by itself. */
const NEVER_MS = 30 * 60_000;

let w: InviteWorld;
let tried: string[];
let others: string[];
let handedOver: string[];
let finish: () => void;
let request: Promise<unknown>;

beforeAll(async () => {
  w = await openInviteWorld();
});
afterAll(() => w.close());

const idOf = async (email: string): Promise<string> => {
  const { items } = (await as(w).get('/people?limit=100')).body as { items: Person[] };
  return items.find((person) => person.email === email)?.id ?? '';
};
const cardOf = async (id: string) => Person.parse((await as(w).get(`/people/${id}`)).body).invite;
const resend = async (id: string) => (await as(w).post(`/people/${id}/invite/resend`)).status;
const again = async (email: string) =>
  InvitesResponse.parse(
    (
      await as(w)
        .post('/invites')
        .send({ emails: [email] })
    ).body,
  ).results[0];

/** The server stopped at this point, and the clock went on. */
async function aMinutePasses(ids: readonly string[]): Promise<void> {
  const { lastSentAt, expiresAt, userId } = schema.personInvites;
  await w.t.db
    .update(schema.personInvites)
    .set({ lastSentAt: sql`${lastSentAt} - ${MINUTE}`, expiresAt: sql`${expiresAt} - ${MINUTE}` })
    .where(inArray(userId, [...ids]));
}

/** A list of eight whose first mails get no answer, so the others are not reached. */
beforeEach(async () => {
  handedOver = [];
  const pending = new Promise<MailResult>((resolve) => {
    finish = () => resolve({ outcome: 'sent' });
  });
  const mailer: Mailer = {
    configured: true,
    send: ({ to }) => {
      handedOver.push(to);
      return pending;
    },
  };
  const emails = Array.from({ length: 8 }, anAddress);
  request = as(w, w.admin, { mailer, sendTimeoutMs: NEVER_MS, batchTimeoutMs: NEVER_MS })
    .post('/invites')
    .send({ emails })
    .expect(200)
    .then((response) => response);
  await vi.waitFor(() => expect(handedOver).toHaveLength(5), { timeout: 10_000 });
  tried = await Promise.all(handedOver.map(idOf));
  others = await Promise.all(emails.filter((email) => !handedOver.includes(email)).map(idOf));
});

afterEach(async () => {
  finish();
  try {
    await request;
  } finally {
    vi.useRealTimers();
  }
});

describe('while a list of invites is going out', () => {
  it('never sends the rest once the list shows them as failed', async () => {
    const card = await cardOf(others[0]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.parse(card?.sentAt ?? '') + 60_000);
    expect(await cardOf(others[0])).not.toHaveProperty('unsure');
    finish();
    await request;
    expect(handedOver).toHaveLength(5);
  });

  it('says of nobody that their email failed, and sends nobody a second one', async () => {
    for (const id of [...tried, ...others]) {
      expect(await cardOf(id)).toMatchObject({ mail: 'failed', unsure: true });
    }
    expect(await resend(others[0])).toBe(429);
    const { email } = Person.parse((await as(w).get(`/people/${others[0]}`)).body);
    expect(await again(email)).toMatchObject({ outcome: 'just_invited' });
  });
});

describe('after the server stopped in the middle of a list', () => {
  it('keeps an unknown outcome from before mail starts were recorded uncertain', async () => {
    await w.t.db
      .update(schema.personInvites)
      .set({ mailBegunAt: null })
      .where(inArray(schema.personInvites.userId, tried));
    await aMinutePasses(tried);
    expect(await cardOf(tried[0])).toMatchObject({ mail: 'failed', unsure: true });
  });

  it('says only of those whose mail was begun that it may have arrived', async () => {
    await aMinutePasses([...tried, ...others]);

    for (const id of tried) {
      expect(await cardOf(id)).toMatchObject({ mail: 'failed', unsure: true });
    }
    for (const id of others) {
      const card = await cardOf(id);
      expect(card).toMatchObject({ mail: 'failed' });
      expect(card).not.toHaveProperty('unsure');
    }
  });

  it('sends the others their invite at once', async () => {
    await aMinutePasses(others);

    expect(await resend(others[0])).toBe(200);
    expect(await cardOf(others[0])).toMatchObject({ mail: 'sent' });
    const { email } = Person.parse((await as(w).get(`/people/${others[1]}`)).body);
    expect(await again(email)).toMatchObject({ outcome: 'invited', mail: 'sent' });
  });
});
