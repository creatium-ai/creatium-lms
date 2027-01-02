import { and, count, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  finishedAt,
  hideItem,
  saveItems,
  seedInModules,
  type InModules,
} from '../../../__tests__/course-item-seeds.js';
import { seedGroup } from '../../../__tests__/groups.js';
import { seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { wholeOrganisation } from '../../../unit-scope.js';
import { listCourseLearners } from '../../lists.js';
import { confirmCompletion } from '../../progress.js';
import { listKeptResults } from '../../scores.js';
import { launchItem } from '../launch.js';
import { searchMyLessons } from '../../../lesson-search/search.js';
import { findMyOutline } from '../outline.js';

const { attempts, courseItems, courses, enrolments } = schema;

const url = process.env.TEST_POSTGRES_URL;
const PEOPLE = 20_000;
const ITEMS = 200;
/** How many of the items each person has done, and how many people have done all but one. */
const DONE = 10;
const NEARLY = 1_000;
/** The web waits eight seconds for most answers. A PC with other work is several times slower. */
const SAVE_LIMIT_MS = process.env.CI ? 8_000 : 30_000;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)(`${ITEMS} items and ${PEOPLE} people`, { timeout: 180_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let who: InModules;
  const took: Record<string, number> = {};

  const timed = async <T>(step: string, run: () => Promise<T>): Promise<T> => {
    const started = performance.now();
    const result = await run();
    took[step] = Math.round(performance.now() - started);
    return result;
  };

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'course_items_scale');
    db = pg.db as unknown as TestDb;
    who = await seedInModules(
      db,
      await seedOrganisation(db),
      Array.from({ length: 100 }, () => ({})),
    );
    const module = await seedModule(
      db,
      { organisationId: who.organisationId, courseId: who.courseId },
      1,
    );
    for (let position = 0; position < ITEMS - 100; position += 1) {
      who.items.push(await seedItem(db, module, position));
    }
    const { organisationId, courseId } = who;
    await timed('people', () =>
      pg.pool.query(
        `with person as (
           insert into users (organisation_id, email, status)
           select $1, 'p' || n || '@example.test', 'active' from generate_series(1, $2::int) n
           returning id)
         insert into enrolments (organisation_id, user_id, course_id)
         select $1, id, $3 from person`,
        [organisationId, PEOPLE, courseId],
      ),
    );
    await timed('attempts', () =>
      pg.pool.query(
        `with ranked as (
           select id, row_number() over (order by id) as place from enrolments
           where course_id = $1 and id <> $2),
         own as (
           insert into attempts (organisation_id, enrolment_id, number)
           select $3, id, 1 from ranked)
         insert into attempts (organisation_id, enrolment_id, item_id, number, progress, completed_at)
         select $3, r.id, i.id, i.place + 1, 1, now()
         from ranked r
         join (select id, row_number() over (order by id) as place from course_items
               where course_id = $1) i
           on i.place <= case when r.place <= $5 then $6::int - 1 else $4::int end`,
        [courseId, who.id, organisationId, DONE, NEARLY, ITEMS],
      ),
    );
  }, 180_000);

  afterAll(async () => {
    console.info(`${ITEMS} items, ${PEOPLE} people, in ms: ${JSON.stringify(took)}`);
    await pg.close();
  });

  const finish = async (itemId: string) => {
    const result = await launchItem(db, { ...who, itemId });
    const attemptId = result.status === 'launched' ? result.attempt.id : '';
    return confirmCompletion(db, { ...who, attemptId });
  };

  const finished = async () =>
    (
      await db
        .select({ count: count() })
        .from(enrolments)
        .where(and(eq(enrolments.courseId, who.courseId), isNotNull(enrolments.completedAt)))
    )[0].count;

  // Nothing was analysed above, as right after a busy hour: the plans have no figures to go by.
  it('one person does every item, each in a moment, and is finished with the last', async () => {
    const each: number[] = [];
    for (const itemId of who.items) {
      const started = performance.now();
      expect((await finish(itemId)).status).toBe('ok');
      each.push(performance.now() - started);
    }
    each.sort((a, b) => a - b);
    took.oneItemMedian = Math.round(each[ITEMS / 2]);
    took.oneItemSlowest = Math.round(each[ITEMS - 1]);
    expect(await finishedAt(db, who.id)).toBeInstanceOf(Date);
    expect(each[ITEMS / 2]).toBeLessThan(200);
  });

  it('the outline and a page of learners are read in a moment', async () => {
    const outline = await timed('outline', () => findMyOutline(db, who));
    expect(outline).toMatchObject({ outline: { itemCounts: { total: ITEMS, completed: ITEMS } } });
    const { courseId, organisationId } = who;
    const request = { scope: wholeOrganisation(organisationId), courseId, limit: 100 };
    const page = await timed('learners', () => listCourseLearners(db, request));
    expect(page?.items).toHaveLength(100);
    const ids = page?.items.map(({ enrolmentId }) => enrolmentId) ?? [];
    expect(await timed('scores', () => listKeptResults(db, organisationId, ids))).toEqual([]);
    expect(took.outline).toBeLessThan(1_000);
    expect(took.learners).toBeLessThan(1_000);
    expect(took.scores).toBeLessThan(1_000);
  });

  it('a search of its lessons is as quick when they open in order', async () => {
    const { rows } = await pg.pool.query<{ user_id: string }>(
      `select e.user_id from enrolments e join attempts a on a.enrolment_id = e.id
       where e.course_id = $1 and a.item_id is not null and e.id <> $2
       group by e.user_id having count(*) = $3 limit 1`,
      [who.courseId, who.id, DONE],
    );
    const request = { ...who, userId: rows[0].user_id, typed: 'guide', limit: 10 };
    for (const inOrder of [false, true]) {
      await db.update(courses).set({ inOrder }).where(eq(courses.id, who.courseId));
      const each: number[] = [];
      for (let round = 0; round < 21; round += 1) {
        const started = performance.now();
        expect((await searchMyLessons(db, request))?.items).toHaveLength(10);
        each.push(performance.now() - started);
      }
      each.sort((a, b) => a - b);
      took[inOrder ? 'searchInOrder' : 'search'] = Math.round(each[10] * 10) / 10;
    }
    await db.update(courses).set({ inOrder: false }).where(eq(courses.id, who.courseId));
    expect(took.searchInOrder).toBeLessThan(200);
  });

  it('a save works out everyone again, and finishes those who had done the rest', async () => {
    const [last] = (
      await db.execute<{ id: string }>(
        sql`select id from course_items where course_id = ${who.courseId} order by id desc limit 1`,
      )
    ).rows;
    await timed('removing', () => saveItems(db, who, (tx) => hideItem(tx, last.id)));
    expect(await finished()).toBe(NEARLY + 1);

    await db.execute(sql`analyze`);
    await timed('adding', () => saveItems(db, who, (tx) => seedItem(tx, who.module, 99)));
    expect(await finished()).toBe(NEARLY + 1);
    const [{ progress }] = await db
      .select({ progress: attempts.progress })
      .from(attempts)
      .innerJoin(enrolments, eq(enrolments.id, attempts.enrolmentId))
      .where(sql`${attempts.itemId} is null and ${enrolments.completedAt} is null`)
      .limit(1);
    expect(progress).toBeCloseTo(DONE / ITEMS);
    expect(Math.max(took.removing, took.adding)).toBeLessThan(SAVE_LIMIT_MS);
  });

  it('a save is as quick when 40 lessons are for some people only', async () => {
    const group = await seedGroup(db, who.organisationId);
    const { rows } = await pg.pool.query<{ id: string }>(
      `select id from course_items where course_id = $1 and removed_at is null
       order by position desc, id limit 40`,
      [who.courseId],
    );
    const opensFor = { match: 'all' as const, conditions: [{ group }] };
    const ids = rows.map(({ id }) => id);
    await timed('forSome', () =>
      saveItems(db, who, (tx) =>
        tx.update(courseItems).set({ opensFor }).where(inArray(courseItems.id, ids)),
      ),
    );
    expect(took.forSome).toBeLessThan(SAVE_LIMIT_MS);
    // Nobody is in the group, so a learner who began none of the 40 has that many fewer to do.
    const least = await pg.pool.query<{ share: number }>(
      `select max(own.progress) as share from attempts own
       join enrolments e on e.id = own.enrolment_id
       where e.course_id = $1 and own.item_id is null and own.completed_at is null`,
      [who.courseId],
    );
    expect(least.rows[0].share).toBeGreaterThanOrEqual(DONE / (ITEMS - 30));
  });

  it('and when each of the 40 has a rule of its own', async () => {
    const { courseId, organisationId } = who;
    const limited = await pg.pool.query<{ id: string }>(
      'select id from course_items where course_id = $1 and opens_for is not null order by id',
      [courseId],
    );
    const own = await Promise.all(
      limited.rows.map(async ({ id }) => ({ id, group: await seedGroup(db, organisationId) })),
    );
    await pg.pool.query(
      `insert into group_members (organisation_id, group_id, user_id)
       select $1, g.id, e.user_id
       from unnest($2::uuid[]) with ordinality g(id, place)
       join (select user_id, row_number() over (order by id) as place from enrolments
             where course_id = $3) e on (e.place + g.place) % 4 = 0`,
      [organisationId, own.map(({ group }) => group), courseId],
    );
    await timed('ownRules', () =>
      saveItems(db, who, async (tx) => {
        for (const { id, group } of own) {
          const opensFor = { match: 'all' as const, conditions: [{ group }] };
          await tx.update(courseItems).set({ opensFor }).where(eq(courseItems.id, id));
        }
      }),
    );
    expect(took.ownRules).toBeLessThan(SAVE_LIMIT_MS);
    // Each is in a quarter of the groups, and a learner who began ten lessons has those to do too.
    const { rows } = await pg.pool.query<{ least: number; most: number }>(
      `select min(round(${DONE} / own.progress))::int as least,
         max(round(${DONE} / own.progress))::int as most
       from attempts own join enrolments e on e.id = own.enrolment_id
       where e.course_id = $1 and own.item_id is null and own.completed_at is null`,
      [courseId],
    );
    expect(rows[0].least).toBeGreaterThanOrEqual(ITEMS - 40 + 10);
    expect(rows[0].most).toBeLessThanOrEqual(ITEMS - 40 + 10 + DONE);
  });
});
