import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  calendarLinkSince,
  calendarOwner,
  endCalendarLink,
  listDueCourses,
  saveCalendarLink,
  type CalendarOwner,
} from '../calendar-links.js';
import { deactivatePerson } from '../people/status.js';
import { auditEvents, organisations, users } from '../schema.js';
import { enrolByHand } from '../courses/enrol-by-hand.js';
import { type Database } from '../sign-in.js';
import { seedCourse, unnamed } from './course-seeds.js';
import { policy, seedActor, seedSignedIn } from './people.js';
import { openRealPostgres, type RealPostgres } from './real-postgres.js';
import { seedOrganisation, type OpenTestDb } from './test-db.js';

const url = process.env.TEST_POSTGRES_URL;
const keyOf = (digit: string): string => digit.repeat(64);
const [FIRST, SECOND, THIRD] = ['a', 'b', 'c'].map(keyOf);

// The in-process database has one connection, so it cannot run two of these at once.
describe.skipIf(!url)(
  'a calendar link and what else happens meanwhile',
  { timeout: 60_000 },
  () => {
    let pg: RealPostgres;
    let db: Database & OpenTestDb['db'];
    let me: { id: string; organisationId: string; requestId: null };

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'calendar_links');
      db = pg.db as unknown as typeof db;
    });
    afterAll(() => pg.close());
    beforeEach(async () => {
      const organisationId = await seedOrganisation(db);
      me = { id: await seedSignedIn(db, organisationId), organisationId, requestId: null };
      await db.execute('delete from calendar_links');
    });

    const person = () => ({ userId: me.id, organisationId: me.organisationId });
    const since = () => calendarLinkSince(db, person());
    const save = (keyHash: string, replaces: Date | null) =>
      saveCalendarLink(db, me, { keyHash, replaces });
    const opens = async (keyHash: string) => (await calendarOwner(db, keyHash)) !== undefined;

    /** Runs both up to the row of the person, in this order, and then lets them go on. */
    async function together<A, B>(first: () => Promise<A>, second: () => Promise<B>) {
      const waiting = async () =>
        (
          await pg.pool.query(
            "select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
          )
        ).rowCount;
      const gate = await pg.pool.connect();
      try {
        await gate.query('begin');
        await gate.query('select 1 from users where id = $1 for update', [me.id]);
        const one = first();
        await expect.poll(waiting, { timeout: 10_000 }).toBe(1);
        const two = second();
        await expect.poll(waiting, { timeout: 10_000 }).toBe(2);
        await gate.query('rollback');
        return await Promise.all([one, two]);
      } finally {
        await gate.query('rollback');
        gate.release();
      }
    }

    it('makes one link of two that are asked for at once, and tells the other', async () => {
      const answers = await together(
        () => save(FIRST, null),
        () => save(SECOND, null),
      );
      expect(answers).toEqual([{ createdAt: await since(), renewed: false }, 'changed']);
      expect([await opens(FIRST), await opens(SECOND)]).toEqual([true, false]);
      const kept = await db.select().from(auditEvents).where(eq(auditEvents.targetId, me.id));
      expect(kept.map(({ action }) => action)).toEqual(['person.calendar_link_made']);
    });

    it('replaces the link once when a new one is asked for twice', async () => {
      await save(FIRST, null);
      const seen = await since();
      const [one, two] = await together(
        () => save(SECOND, seen),
        () => save(THIRD, seen),
      );
      expect([one, two]).toEqual([{ createdAt: await since(), renewed: true }, 'changed']);
      expect(await Promise.all([FIRST, SECOND, THIRD].map(opens))).toEqual([false, true, false]);
    });

    it('is off once turned off, also when a new one was on its way', async () => {
      await save(FIRST, null);
      const seen = await since();
      const [, ended] = await together(
        () => save(SECOND, seen),
        () => endCalendarLink(db, me),
      );
      expect(ended).toBe(true);
      expect(await since()).toBeNull();
      expect(await Promise.all([FIRST, SECOND].map(opens))).toEqual([false, false]);
    });

    it.each(['the link first', 'the deactivation first'])(
      'leaves no link to someone deactivated meanwhile, %s',
      async (order) => {
        const admin = await seedActor(db, me.organisationId, 'admin');
        const steps = [
          () => save(FIRST, null),
          () => deactivatePerson(db, admin, policy('people'), me.id),
        ];
        const [first, second] = order === 'the link first' ? steps : steps.toReversed();
        await together<unknown, unknown>(first, second);
        const [row] = await db.select().from(users).where(eq(users.id, me.id));
        expect(row.status).toBe('deactivated');
        expect(await since()).toBeNull();
      },
    );

    // Who asks is known by now, and the courses are read next.
    describe('while a calendar is read', () => {
      let owner: CalendarOwner;
      beforeEach(async () => {
        const courseId = await seedCourse(db, me.organisationId);
        const dueAt = new Date('2099-01-12T23:59:59.999Z');
        await enrolByHand(db, unnamed(me.organisationId), { courseId, userId: me.id, dueAt });
        await save(FIRST, null);
        owner = (await calendarOwner(db, FIRST))!;
        expect(await listDueCourses(db, owner, FIRST)).toHaveLength(1);
      });
      const close = () =>
        db
          .update(organisations)
          .set({ closedAt: new Date() })
          .where(eq(organisations.id, me.organisationId));

      it.each([
        ['the link is replaced', async () => save(SECOND, await since())],
        ['the link is turned off', () => endCalendarLink(db, me)],
        [
          'the person is deactivated',
          async () =>
            deactivatePerson(
              db,
              await seedActor(db, me.organisationId, 'admin'),
              policy('people'),
              me.id,
            ),
        ],
        ['the company is closed', close],
      ])('answers no calendar, not even an empty one, once %s', async (_, happens) => {
        await happens();
        expect(await listDueCourses(db, owner, FIRST)).toBeUndefined();
      });

      it('makes a link that opens nothing when the company closes first', async () => {
        await close();
        await save(SECOND, await since());
        expect(await opens(SECOND)).toBe(false);
      });
    });
  },
);
