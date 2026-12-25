import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Database } from '@open-lms/db';
import { openRealPostgres, type RealPostgres } from '@open-lms/db/testing';
import { type InvitedPerson, type JoinByInvite } from '../../invites/accounts.js';
import { accountsOfOneCompany } from '../shared-accounts.js';

const url = process.env.TEST_POSTGRES_URL;

const invited = (email: string): InvitedPerson => ({
  personId: crypto.randomUUID(),
  organisationId: crypto.randomUUID(),
  email,
  secondStep: false,
});

/** A sign-in server that answers when the test says so. */
function slowServer() {
  const asked: string[] = [];
  let answer = (): void => undefined;
  const answered = new Promise<void>((resolve) => {
    answer = () => resolve();
  });
  const join: JoinByInvite = async ({ email }) => {
    asked.push(email);
    await answered;
    return { ok: true };
  };
  return { asked, answer: () => answer(), join };
}

// The database of the other tests has one connection. Two joins at once need two.
describe.skipIf(!url)('joining on a real Postgres', { timeout: 60_000 }, () => {
  let real: RealPostgres;
  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'join_alone');
  });
  afterAll(() => real.close());

  const joining = (join: JoinByInvite) => {
    const accounts = accountsOfOneCompany(() => real.db as unknown as Database, {
      ensureFor: () => Promise.resolve(),
      join,
    });
    return async (email: string) => accounts.join?.(invited(email));
  };

  it('answers 429 to a second join for the same address meanwhile', async () => {
    const server = slowServer();
    const join = joining(server.join);
    const first = join('ada@example.test');
    await expect.poll(() => server.asked).toHaveLength(1);

    await expect(join('Ada@example.test')).rejects.toMatchObject({
      status: 429,
      code: 'too_many_requests',
    });

    server.answer();
    expect(await first).toEqual({ ok: true });
    expect(server.asked).toEqual(['ada@example.test']);
    expect(await join('ada@example.test')).toEqual({ ok: true });
  });

  it('lets three in at a time and has the others wait, so the database stays free', async () => {
    const server = slowServer();
    const join = joining(server.join);
    const all = Array.from({ length: 12 }, (_, at) => join(`person${at}@example.test`));
    await expect.poll(() => server.asked).toHaveLength(3);

    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(server.asked).toHaveLength(3);

    server.answer();
    expect(await Promise.all(all)).toEqual(all.map(() => ({ ok: true })));
    expect(new Set(server.asked).size).toBe(12);
  });
});
