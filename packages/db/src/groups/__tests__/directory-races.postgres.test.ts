import { eq } from 'drizzle-orm';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { deleteGroupByHand, followDirectory, updateGroupByHand } from '../index.js';

const { courses, enrolmentRules, enrolments, groupMembers, groups, organisations, users } = schema;

// The in-process database has one connection, so it cannot run two writers at once. These need
// TEST_POSTGRES_URL, a real Postgres whose user may create a database; without it they are skipped.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 25;

describe.skipIf(!url)('directory groups while others write', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: Database;
  let org: string;
  let userId: string;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'directory_races');
    db = pg.db as unknown as Database;
  }, 120_000);
  afterAll(() => pg.close());
  beforeEach(async () => {
    [{ id: org }] = await pg.db.insert(organisations).values({ name: 'Races' }).returning();
    [{ id: userId }] = await pg.db
      .insert(users)
      .values({ organisationId: org, email: 'someone@example.test', status: 'active' })
      .returning();
  });

  const actor = () => ({ id: null, organisationId: org, requestId: null });
  const linked = async (directoryPath: string): Promise<string> => {
    const values = { organisationId: org, name: directoryPath, directoryPath };
    const [{ id: groupId }] = await pg.db.insert(groups).values(values).returning();
    const [{ id: courseId }] = await pg.db
      .insert(courses)
      .values({ organisationId: org, title: directoryPath })
      .returning();
    await pg.db
      .insert(enrolmentRules)
      .values({ organisationId: org, courseId, kind: 'group', groupId });
    return groupId;
  };
  const visit = (paths: string[], second = 1) =>
    followDirectory(
      db,
      { organisationId: org, id: userId },
      { paths, issuedAt: new Date(second * 1000) },
    );
  const held = async () =>
    (await pg.db.select().from(groupMembers).where(eq(groupMembers.userId, userId)))
      .map((row) => row.groupId)
      .sort();
  const standing = async () =>
    (await pg.db.select().from(enrolments).where(eq(enrolments.userId, userId))).filter(
      (row) => row.removedAt === null,
    ).length;

  const untilOneWaits = async (): Promise<void> => {
    for (let tries = 0; tries < 90; tries += 1) {
      const { rows } = await pg.pool.query(
        `select 1 from pg_stat_activity
         where datname = current_database() and wait_event_type = 'Lock'`,
      );
      if (rows.length > 0) {
        return;
      }
      await sleep(10);
    }
    throw new Error('the sign-in never waited');
  };

  it('leaves one whole list when two arrive together, and the newer one when they differ in age', async () => {
    const [a, b, c] = [await linked('/A'), await linked('/B'), await linked('/C')];
    for (let round = 1; round <= ROUNDS; round += 1) {
      const equal = round * 10;
      await Promise.all([visit(['/A', '/C'], equal), visit(['/B', '/C'], equal)]);
      expect([[a, c].sort(), [b, c].sort()]).toContainEqual(await held());
      await visit([], equal + 1);
      await Promise.all([visit(['/A'], equal + 2), visit(['/B', '/C'], equal + 3)]);
      // The older one may have come first; it never comes last.
      expect(await held()).toEqual([b, c].sort());
      expect(await standing()).toBe(2);
    }
  });

  it('ends with nobody from the old path when an admin edits it at the same moment', async () => {
    const id = await linked('/A');
    for (let round = 1; round <= ROUNDS; round += 1) {
      const now = { directoryPath: '/A' };
      const [saved] = await Promise.all([
        updateGroupByHand(db, actor(), id, { directoryPath: '/New', was: now }),
        visit(['/A'], round),
      ]);
      expect(saved.ok).toBe(true);
      expect(await held()).toEqual([]);
      expect(await standing()).toBe(0);
      await updateGroupByHand(db, actor(), id, { directoryPath: '/A' });
      await visit(['/A'], round);
      expect(await standing()).toBe(1);
    }
  });

  it('adds nobody by a path that an admin changed while the sign-in waited for the group', async () => {
    const id = await linked('/A');
    const admin = await pg.pool.connect();
    try {
      await admin.query('begin');
      await admin.query(`update groups set directory_path = '/New' where id = $1`, [id]);
      const visiting = visit(['/A']);
      await untilOneWaits();
      await admin.query('commit');
      expect(await visiting).toBe(true);
    } finally {
      admin.release();
    }
    expect(await held()).toEqual([]);
  });

  it('goes on when the group is deleted at the same moment', async () => {
    for (let round = 1; round <= ROUNDS; round += 1) {
      const id = await linked('/Gone');
      const [deleted] = await Promise.all([
        deleteGroupByHand(db, actor(), id),
        visit(['/Gone'], round),
      ]);
      // A rule points at the group, so it stays; what counts is that neither one failed.
      expect(deleted).toBe('in_use');
      await pg.db.delete(enrolmentRules);
      await Promise.all([deleteGroupByHand(db, actor(), id), visit([], round), visit([], round)]);
      expect(await held()).toEqual([]);
    }
  });

  it('gives up after a second, and says so, while a long change holds the rules', async () => {
    await linked('/A');
    const other = await pg.pool.connect();
    try {
      await other.query('begin');
      await other.query('select enrolment_rules_lock($1)', [org]);
      const start = Date.now();
      expect(await visit(['/A'])).toBe(false);
      expect(Date.now() - start).toBeLessThan(3000);
      expect(await held()).toEqual([]);
    } finally {
      await other.query('rollback');
      other.release();
    }
    expect(await visit(['/A'])).toBe(true);
    expect(await standing()).toBe(1);
  });
});
