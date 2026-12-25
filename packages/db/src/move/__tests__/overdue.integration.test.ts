import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { anyone, tokenFor } from '../../__tests__/every-table-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { listCompanies, setCompanyClosed } from '../../companies/changes.js';
import { type PeopleActor } from '../../people/types.js';
import * as schema from '../../schema.js';
import { makeMoveCode } from '../leave.js';
import { cancelMoveByKey, connectMove, finishMoveOut, pauseForMove } from '../new-server.js';
import { companiesWithOverdueMove, endOverdueMove } from '../overdue.js';
import { cancelPausedMove } from '../paused.js';
import { sendMovedPage, sizeOfMove } from '../send.js';

const { auditEvents, companyMoves, organisations } = schema;
const HOURS = 12;
const FROM = { requestId: 'new-lms', policy: anyone };
const PEOPLE = { table: 'users', after: null };

let t: OpenTestDb;
let oak: string;
let slug: string;
let key: { keyHash: string; pauseHours: number };
let codeHash: string;
let admin: PeopleActor;
let serial = 0;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

/** A company with a code that a new LMS has used. */
beforeEach(async () => {
  serial += 1;
  slug = `oak-${serial}`;
  oak = await seedOrganisation(t.db);
  await t.db.update(organisations).set({ slug }).where(eq(organisations.id, oak));
  const id = await seedPerson(t.db, oak, { status: 'active' });
  codeHash = tokenFor(`code ${serial}`).tokenHash;
  key = { keyHash: tokenFor(`key ${serial}`).tokenHash, pauseHours: HOURS };
  admin = { id, organisationId: oak, requestId: 'admin' };
  await makeMoveCode(t.db, admin, anyone, { codeHash, lifetimeMinutes: 60 });
  await connectMove(t.db, { codeHash, keyHash: key.keyHash }, FROM);
});

/** As if everything so far had happened that much earlier. */
async function wait(minutes: number) {
  const earlier = sql`make_interval(mins => ${minutes}::int)`;
  await t.db.execute(sql`update company_moves set connected_at = connected_at - ${earlier},
    paused_at = paused_at - ${earlier},
    finished_at = finished_at - ${earlier} where organisation_id = ${oak}`);
  await t.db.execute(
    sql`update organisations set closed_at = closed_at - ${earlier} where id = ${oak}`,
  );
}
const LIMIT = HOURS * 60;
const pause = () => pauseForMove(t.db, key, FROM);
const finish = () => finishMoveOut(t.db, key, FROM);
const end = () => endOverdueMove(t.db, oak, HOURS);
const isOverdue = async () => (await companiesWithOverdueMove(t.db, HOURS)).includes(oak);
const isClosed = async () => {
  const [row] = await t.db.select().from(organisations).where(eq(organisations.id, oak));
  return row.closedAt !== null;
};

describe('a new LMS that takes too long', () => {
  it('has its time from the pause, and not a minute less', async () => {
    await wait(LIMIT - 5);
    await pause();
    await wait(LIMIT - 5);
    expect(await isOverdue()).toBe(false);
    expect(await end()).toBe(false);
    expect(await isClosed()).toBe(true);
    expect(await sendMovedPage(t.db, key, PEOPLE)).toHaveProperty('rows');
  });

  it('loses the company, which opens again once and is on record without a person', async () => {
    await pause();
    await wait(LIMIT + 1);
    expect(await isOverdue()).toBe(true);
    expect(await end()).toBe(true);
    expect(await isClosed()).toBe(false);
    expect(await isOverdue()).toBe(false);
    expect(await end()).toBe(false);
    const events = await t.db.select().from(auditEvents).where(eq(auditEvents.organisationId, oak));
    const canceled = events.filter(({ action }) => action === 'organisation.move_canceled');
    expect(canceled.map(({ actorId }) => actorId)).toEqual([null]);
  });

  it('gets nothing for its late answers, before the company is open again and after', async () => {
    await pause();
    await wait(LIMIT + 1);
    const late = async () => {
      expect(await sendMovedPage(t.db, key, PEOPLE)).toBe('unknown');
      expect(await sizeOfMove(t.db, key)).toBeUndefined();
      expect(await pause()).toBe('unknown');
      const again = { codeHash, keyHash: tokenFor(`late ${serial}`).tokenHash };
      expect(await connectMove(t.db, again, FROM)).toBeUndefined();
    };
    await late();
    await end();
    await late();
    expect(await cancelMoveByKey(t.db, key.keyHash, 'late')).toBe('canceled');
    expect(await isClosed()).toBe(false);
  });

  it('cannot pause the company long after it got its key', async () => {
    await wait(LIMIT + 1);
    expect(await pause()).toBe('unknown');
    expect(await end()).toBe(true);
    expect(await isClosed()).toBe(false);
  });

  it('does not open a company that the operator closed', async () => {
    await pause();
    await setCompanyClosed(t.db, slug, true);
    await wait(LIMIT + 1);
    expect(await end()).toBe(false);
    expect(await isClosed()).toBe(true);
  });

  it('cannot finish the move once its time is over, before the company is open again and after', async () => {
    await pause();
    await wait(LIMIT + 1);
    expect(await finish()).toBe('unknown');
    await end();
    expect(await finish()).toBe('unknown');
    expect(await isClosed()).toBe(false);
  });

  it('does not end a move whose code nobody used', async () => {
    await t.db
      .update(companyMoves)
      .set({ keyHash: null, connectedAt: null })
      .where(eq(companyMoves.organisationId, oak));
    expect(await isOverdue()).toBe(false);
  });
});

describe('a move that is finished', () => {
  it('stays closed for good, however much time passes', async () => {
    expect(await finish()).toBe('not_paused');
    await pause();
    expect(await finish()).toBe('finished');
    await wait(LIMIT + 1);
    expect(await isOverdue()).toBe(false);
    expect(await end()).toBe(false);
    expect(await isClosed()).toBe(true);
    // The answer may have been lost, so the new LMS can ask again.
    expect(await finish()).toBe('finished');
  });

  it('is not undone by the key, and sends nothing more', async () => {
    await pause();
    await finish();
    // Never what a canceled move answers: the new LMS would throw away the only copy in use.
    expect(await cancelMoveByKey(t.db, key.keyHash, 'late')).toBe('finished');
    expect(await pause()).toBe('unknown');
    expect(await sendMovedPage(t.db, key, PEOPLE)).toBe('unknown');
    expect(await isClosed()).toBe(true);
  });

  it('is undone only by the operator', async () => {
    await pause();
    await finish();
    expect(await setCompanyClosed(t.db, slug, true)).toBe('unchanged');
    expect(await setCompanyClosed(t.db, slug, false)).toBe('had_moved');
    expect(await isClosed()).toBe(false);
    expect(await finish()).toBe('unknown');
    expect(await cancelMoveByKey(t.db, key.keyHash, 'late')).toBe('canceled');
    // Closed once more, for a reason that has nothing to do with the move.
    expect(await setCompanyClosed(t.db, slug, true)).toBe('changed');
    expect(await finish()).toBe('unknown');
    expect(await cancelMoveByKey(t.db, key.keyHash, 'late')).toBe('canceled');
    const shown = (await listCompanies(t.db)).find((company) => company.slug === slug);
    expect(shown?.moved).toBe(false);
  });

  it('stays closed under an API from before `finished_at`, which takes it for one going on', async () => {
    const olderApi = [
      () => end(),
      () => cancelMoveByKey(t.db, key.keyHash, 'older'),
      () => cancelPausedMove(t.db, admin, anyone),
    ];
    await pause();
    await finish();
    await wait(LIMIT + 1);
    for (const act of olderApi) {
      // What it sees: a move that is neither canceled nor finished.
      const unseen = { finishedAt: null, canceledAt: null };
      await t.db.update(companyMoves).set(unseen).where(eq(companyMoves.organisationId, oak));
      await act();
      expect(await isClosed()).toBe(true);
    }
    // It has marked the move as canceled. The new LMS still learns that it is the one in use.
    await t.db.execute(sql`update company_moves set canceled_at = now(),
      finished_at = (select closed_at from organisations where id = ${oak})
      where organisation_id = ${oak}`);
    expect(await cancelMoveByKey(t.db, key.keyHash, 'late')).toBe('finished');
    expect(await finish()).toBe('finished');
    // And the operator is still told, before they open it and when they do.
    const shown = (await listCompanies(t.db)).find((company) => company.slug === slug);
    expect(shown?.moved).toBe(true);
    expect(await setCompanyClosed(t.db, slug, false)).toBe('had_moved');
  });

  it('says nothing about the next move, which another new LMS has the key of', async () => {
    await pause();
    await finish();
    await setCompanyClosed(t.db, slug, false);
    const next = { codeHash: tokenFor(`next ${serial}`).tokenHash, lifetimeMinutes: 60 };
    await makeMoveCode(t.db, admin, anyone, next);
    const keyHash = tokenFor(`next key ${serial}`).tokenHash;
    expect(await connectMove(t.db, { ...next, keyHash }, FROM)).toBeDefined();
    expect(await pauseForMove(t.db, { ...key, keyHash }, FROM)).toBe('paused');
    expect(await finish()).toBe('unknown');
    expect(await cancelMoveByKey(t.db, key.keyHash, 'late')).toBe('canceled');
    expect(await isClosed()).toBe(true);
    expect(await finishMoveOut(t.db, { ...key, keyHash }, FROM)).toBe('finished');
  });

  it('is on record once, under the admin who made the code', async () => {
    await pause();
    await finish();
    await finish();
    const events = await t.db.select().from(auditEvents).where(eq(auditEvents.organisationId, oak));
    const finished = events.filter(({ action }) => action === 'organisation.move_finished');
    expect(finished.map(({ actorId, targetId }) => [actorId, targetId])).toEqual([[admin.id, oak]]);
  });

  it('shows as moved in the list of companies, until the operator opens it', async () => {
    const seen = async () => (await listCompanies(t.db)).find((company) => company.slug === slug);
    await pause();
    expect((await seen())?.moved).toBe(false);
    await finish();
    expect((await seen())?.moved).toBe(true);
    await setCompanyClosed(t.db, slug, false);
    expect((await seen())?.moved).toBe(false);
  });
});
