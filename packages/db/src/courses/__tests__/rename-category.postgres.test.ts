import { eq } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { unnamed } from '../../__tests__/course-seeds.js';
import { policy, seedActor } from '../../__tests__/people.js';
import { MIGRATIONS_FOLDER, type TestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { createCourse, updateCourse } from '../authoring.js';
import { listCourseCategories } from '../categories.js';
import { copyCourse } from '../copy/index.js';
import { giveReadyCourses } from '../give-ready-courses.js';
import { importDrafts } from '../import-drafts.js';
import { renameCourseCategory } from '../rename-category.js';
import { draft, importOf } from './drafts-to-make.js';

const { courses, organisations } = schema;

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('a rename beside someone else, on real Postgres', { timeout: 60_000 }, () => {
  const name = `categories_${crypto.randomUUID().replaceAll('-', '')}`;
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
    [{ id: org }] = await db.insert(organisations).values({ name: 'categories' }).returning();
  });

  const add = async (category: string | null, title = 'A course') =>
    (await createCourse(db, unnamed(org), { title, description: null, category, content: null }))!
      .id;
  const rename = (from: string, to: string, merge?: boolean) =>
    renameCourseCategory(db, unnamed(org), { from, to, merge });
  const courseOf = async (id: string) =>
    (await db.select().from(courses).where(eq(courses.id, id)))[0];
  const names = async () =>
    (await listCourseCategories(db, org, 1)).map(({ category, count }) => [category, count]);
  const waiting = async () =>
    Number(
      (
        await admin.query(
          `select count(*) from pg_stat_activity
           where datname = '${name}' and wait_event_type = 'Lock'`,
        )
      ).rows[0].count,
    );

  /** Does the first and holds it open until the second waits for it, then lets both end. */
  async function inOrder<A, B>(
    first: (tx: Database) => Promise<A>,
    second: () => Promise<B>,
  ): Promise<[A, B]> {
    let later: Promise<B> | undefined;
    const done = await db.transaction(async (tx) => {
      const answer = await first(tx);
      later = second();
      await vi.waitFor(async () => expect(await waiting()).toBe(1), { timeout: 10_000 });
      return answer;
    });
    return [done, await (later as Promise<B>)];
  }

  it('finds a course that is being moved into the category', async () => {
    await add('Sales');
    const moved = await add('Safety');
    const [, renamed] = await inOrder(
      (tx) => updateCourse(tx, unnamed(org), moved, { category: 'Sales' }),
      () => rename('Sales', 'Field sales'),
    );
    expect(renamed).toMatchObject({ status: 'renamed', courses: 2 });
    expect(await names()).toEqual([['Field sales', 2]]);
  });

  it('finds a course that is being added to it', async () => {
    await add('Sales');
    const values = { title: 'New', description: null, category: 'sales', content: null };
    const [, renamed] = await inOrder(
      (tx) => createCourse(tx, unnamed(org), values),
      () => rename('Sales', 'Field sales'),
    );
    expect(renamed).toMatchObject({ courses: 2 });
    expect(await names()).toEqual([['Field sales', 2]]);
  });

  it('finds a copy that is being made of one of its courses', async () => {
    const id = await add('Sales');
    const [, renamed] = await inOrder(
      (tx) => copyCourse(tx, unnamed(org), id),
      () => rename('Sales', 'Field sales'),
    );
    expect(renamed).toMatchObject({ courses: 2 });
    expect(await names()).toEqual([['Field sales', 2]]);
  });

  it('finds the ready courses that are being given to the company', async () => {
    await add('Sales');
    const items = [
      { type: 'link' as const, title: 'Read', description: null, url: 'https://example.com/a' },
    ];
    const about = { title: 'Ready', description: null, category: 'Sales', objectives: [] };
    const [, renamed] = await inOrder(
      (tx) =>
        giveReadyCourses(tx, unnamed(org), [{ ...about, modules: [{ title: 'Start', items }] }]),
      () => rename('Sales', 'Field sales'),
    );
    expect(renamed).toMatchObject({ courses: 2 });
    expect(await names()).toEqual([['Field sales', 2]]);
  });

  it('finds the courses that are being made from a file', async () => {
    await add('Sales');
    const author = await seedActor(db as unknown as TestDb, org, 'author');
    const [, renamed] = await inOrder(
      (tx) => importDrafts(tx, author, policy('courses'), importOf([draft('New', 'Sales')])),
      () => rename('Sales', 'Field sales'),
    );
    expect(renamed).toMatchObject({ courses: 2 });
    expect(await names()).toEqual([['Field sales', 2]]);
  });

  it('comes first: a copy that waited has the new name', async () => {
    const id = await add('Sales');
    const [, copy] = await inOrder(
      (tx) => renameCourseCategory(tx, unnamed(org), { from: 'Sales', to: 'Field sales' }),
      () => copyCourse(db, unnamed(org), id),
    );
    expect(copy).toMatchObject({ course: { category: 'Field sales' } });
    expect(await names()).toEqual([['Field sales', 2]]);
  });

  it('comes first: a save that waited files its course as its author asked, and nothing else', async () => {
    await add('Sales');
    const moved = await add('Safety');
    await inOrder(
      (tx) => renameCourseCategory(tx, unnamed(org), { from: 'Sales', to: 'Field sales' }),
      () => updateCourse(db, unnamed(org), moved, { category: 'Sales' }),
    );
    expect(await names()).toEqual([
      ['Field sales', 1],
      ['Sales', 1],
    ]);
  });

  it.each(['the save', 'the rename'])(
    'loses neither, when %s of a title came first',
    async (who) => {
      const id = await add('Sales');
      const save = (on: Database) => updateCourse(on, unnamed(org), id, { title: 'A better one' });
      const change = (on: Database) =>
        renameCourseCategory(on, unnamed(org), { from: 'Sales', to: 'Field sales' });
      await (who === 'the save'
        ? inOrder(save, () => change(db))
        : inOrder(change, () => save(db)));
      expect(await courseOf(id)).toMatchObject({ title: 'A better one', category: 'Field sales' });
    },
  );

  it('leaves a course where its author moves it at that moment', async () => {
    await add('Sales');
    const left = await add('Sales');
    const [, renamed] = await inOrder(
      (tx) => updateCourse(tx, unnamed(org), left, { category: 'Safety' }),
      () => rename('Sales', 'Field sales'),
    );
    expect(renamed).toMatchObject({ courses: 1 });
    expect((await courseOf(left)).category).toBe('Safety');
  });

  it('takes turns: two that choose the same new name do not become one unasked', async () => {
    await add('Sales');
    await add('Marketing');
    const [first, second] = await inOrder(
      (tx) => renameCourseCategory(tx, unnamed(org), { from: 'Sales', to: 'Growth' }),
      () => rename('Marketing', 'growth'),
    );
    expect(first.status).toBe('renamed');
    expect(second).toEqual({ status: 'in_use' });
  });

  it('takes turns: of two for the same category, the second hears that it is gone', async () => {
    await add('Sales');
    const both = await Promise.all([rename('Sales', 'Growth'), rename('Sales', 'Field sales')]);
    expect(both.map(({ status }) => status).sort()).toEqual(['not_found', 'renamed']);
  });
});
