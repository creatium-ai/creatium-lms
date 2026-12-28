import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { unnamed } from '../../__tests__/course-seeds.js';
import { MIGRATIONS_FOLDER } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { policy, seedActor } from '../../__tests__/people.js';
import { type Database } from '../../sign-in.js';
import { createCourse, updateCourse } from '../authoring.js';
import { listCourseCategories } from '../categories.js';
import { holdCategories, MAX_COURSE_CATEGORIES } from '../category-limit.js';
import { bareCourse } from '../file/__tests__/new-course.js';
import { addCourseFromFile } from '../file/write.js';
import { importDrafts } from '../import-drafts.js';
import { renameCourseCategory } from '../rename-category.js';
import { draft, importOf } from './drafts-to-make.js';

const { courses, organisations } = schema;

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('the last free category, on real Postgres', { timeout: 60_000 }, () => {
  const name = `category_limit_${crypto.randomUUID().replaceAll('-', '')}`;
  let admin: pg.Client;
  let pool: pg.Pool;
  let db: NodePgDatabase<typeof schema>;
  let org: string;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query(`create database ${name}`);
    const own = new URL(url as string);
    own.pathname = `/${name}`;
    pool = new pg.Pool({ connectionString: own.toString(), max: 10 });
    db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  });
  afterAll(async () => {
    await pool.end();
    const drop = () => admin.query(`drop database if exists ${name}`);
    await vi.waitFor(drop, { timeout: 10_000, interval: 100 });
    await admin.end();
  });
  beforeEach(async () => {
    [{ id: org }] = await db.insert(organisations).values({ name: 'category limit' }).returning();
  });

  /** One course in each of so many categories. */
  const fill = (categories: number) =>
    db.execute(sql`insert into courses (organisation_id, title, category)
      select ${org}::uuid, 'Course', 'Subject ' || n from generate_series(1, ${categories}::int) n`);
  const add = (category: string, on: Database = db) =>
    createCourse(on, unnamed(org), { title: 'New', description: null, category, content: null });
  const idIn = async (category: string) => {
    const inIt = and(eq(courses.organisationId, org), eq(courses.category, category));
    return (await db.select({ id: courses.id }).from(courses).where(inIt))[0].id;
  };
  const names = async () => {
    const all = await db
      .selectDistinct({ name: courses.category })
      .from(courses)
      .where(and(eq(courses.organisationId, org), isNotNull(courses.category)));
    return all.length;
  };
  const waiting = async () =>
    Number(
      (
        await admin.query(
          `select count(*) from pg_stat_activity
           where datname = '${name}' and wait_event_type = 'Lock'`,
        )
      ).rows[0].count,
    );

  /** Does the first and holds it open until all of the second wait for it, then lets them end. */
  async function inOrder<A, B>(
    first: (tx: Database) => Promise<A>,
    second: () => Promise<B>,
    waiters = 1,
  ): Promise<[A, B]> {
    let later: Promise<B> | undefined;
    const done = await db.transaction(async (tx) => {
      const answer = await first(tx);
      later = second();
      await vi.waitFor(async () => expect(await waiting()).toBe(waiters), { timeout: 10_000 });
      return answer;
    });
    return [done, await (later as Promise<B>)];
  }

  it('goes to one of two who add a new one at the same moment', async () => {
    await fill(MAX_COURSE_CATEGORIES - 1);
    const ends = await Promise.allSettled(['One', 'Two', 'Three', 'Four'].map((name) => add(name)));
    expect(ends.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(await names()).toBe(MAX_COURSE_CATEGORIES);
  });

  it('is counted after the one who came first has saved', async () => {
    await fill(MAX_COURSE_CATEGORIES - 1);
    const [, second] = await inOrder(
      (tx) => add('First', tx),
      () => add('Second').catch((err: unknown) => err),
    );
    expect(second).toMatchObject({ kind: 'categories', limit: MAX_COURSE_CATEGORIES });
    expect(await names()).toBe(MAX_COURSE_CATEGORIES);
  });

  it('is one for two who type names that look the same at the same moment', async () => {
    await fill(MAX_COURSE_CATEGORIES - 1);
    const saved = await inOrder(
      (tx) => add('Sales  EU', tx),
      () => add('sales\u00a0eu'),
    );
    expect(saved.map((course) => course?.category)).toEqual(['Sales EU', 'sales eu']);
    const listed = await listCourseCategories(db, org, 1);
    expect(listed.filter(({ count }) => count === 2)).toHaveLength(1);
    expect(listed).toHaveLength(MAX_COURSE_CATEGORIES);
  });

  it('is not free while a course is being filed in the category that another one leaves', async () => {
    await fill(MAX_COURSE_CATEGORIES);
    const last = await idIn('Subject 1');
    const [, second] = await inOrder(
      async (tx) => {
        await add('Subject 1', tx);
        await updateCourse(db, unnamed(org), last, { category: null });
      },
      () => add('New').catch((err: unknown) => err),
    );
    expect(second).toMatchObject({ kind: 'categories' });
    expect(await names()).toBe(MAX_COURSE_CATEGORIES);
  });

  /** Two saves that file a course under the name, made ready so that only the save itself is left. */
  const PAIRS: Record<string, (category: string) => Promise<(() => Promise<unknown>)[]>> = {
    'a new course and one that is moved': async (category) => {
      const moved = (await createCourse(db, unnamed(org), {
        title: 'Moved',
        description: null,
        category: null,
        content: null,
      }))!.id;
      return [() => add(category), () => updateCourse(db, unnamed(org), moved, { category })];
    },
    'a course as a file and a file of courses': async (category) => {
      const author = await seedActor(db, org, 'author');
      const drafts = importOf([draft('One', category)]);
      return [
        () => addCourseFromFile(db, unnamed(org), bareCourse({ category })),
        () => importDrafts(db, author, policy('courses'), drafts),
      ];
    },
  };

  describe.each(Object.entries(PAIRS))('%s, under a name that is renamed', (_name, ready) => {
    async function afterRename(categories: number) {
      await fill(categories);
      const saves = await ready('Subject 1');
      const [, ends] = await inOrder(
        (tx) => renameCourseCategory(tx, unnamed(org), { from: 'Subject 1', to: 'Renamed' }),
        () => Promise.allSettled(saves.map((save) => save())),
        saves.length,
      );
      return { ends, saves: saves.length };
    }

    it('are both saved while there is room', async () => {
      const { ends, saves } = await afterRename(MAX_COURSE_CATEGORIES - 1);
      expect(ends.filter(({ status }) => status === 'rejected')).toEqual([]);
      // Counted as well: an import that gave way to another save answers `busy` and does not throw.
      const filed = and(eq(courses.organisationId, org), eq(courses.category, 'Subject 1'));
      expect(await db.$count(courses, filed)).toBe(saves);
      expect(await names()).toBe(MAX_COURSE_CATEGORIES);
    });

    it('both hear of the limit when there is none', async () => {
      const full = { status: 'rejected', reason: { kind: 'categories' } };
      const { ends } = await afterRename(MAX_COURSE_CATEGORIES);
      expect(ends).toMatchObject([full, full]);
      expect(await names()).toBe(MAX_COURSE_CATEGORIES);
    });
  });

  it.each([
    { file: 'a new category', category: 'New', mode: 'ExclusiveLock' },
    { file: 'one that is there', category: 'Subject 1', mode: 'ShareLock' },
  ])('keeps one lock for $file, and gives back what it only looked with', async (asked) => {
    await fill(1);
    await db.transaction(async (tx) => {
      await holdCategories(tx, org, [asked.category]);
      const { rows } = await tx.execute(sql`select mode from pg_locks
        where locktype = 'advisory' and pid = pg_backend_pid()`);
      expect(rows).toEqual([{ mode: asked.mode }]);
    });
  });

  it('does not hold up those who file a course in a category that is there', async () => {
    await fill(2);
    await db.transaction(async (tx) => {
      await add('Subject 1', tx);
      expect(await add('Subject 2')).toMatchObject({ category: 'Subject 2' });
    });
  });
});
