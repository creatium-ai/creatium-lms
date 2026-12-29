import { eq } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { unnamed } from '../../__tests__/course-seeds.js';
import { MIGRATIONS_FOLDER } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { updateCourse, type CourseChanges } from '../authoring.js';
import { type CourseSeen } from '../changed-meanwhile.js';

const { courses, organisations } = schema;

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;
const AT_ONCE = 8;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('saves of one course at once', { timeout: 120_000 }, () => {
  const name = `meanwhile_${crypto.randomUUID().replaceAll('-', '')}`;
  let admin: pg.Client;
  let pool: pg.Pool;
  let db: NodePgDatabase<typeof schema>;
  let organisationId: string;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query(`create database ${name}`);
    const own = new URL(url as string);
    own.pathname = `/${name}`;
    pool = new pg.Pool({ connectionString: own.toString(), max: AT_ONCE });
    db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    const [org] = await db.insert(organisations).values({ name: 'meanwhile' }).returning();
    organisationId = org.id;
  });

  afterAll(async () => {
    await pool.end();
    // Closed connections take a moment to leave; forcing them out throws where nobody listens.
    const drop = () => admin.query(`drop database if exists ${name}`);
    await vi.waitFor(drop, { timeout: 10_000, interval: 100 });
    await admin.end();
  });

  const aCourse = async (): Promise<string> => {
    const [{ id }] = await db.insert(courses).values({ organisationId, title: 'Old' }).returning();
    return id;
  };
  const stored = async (id: string) => {
    const [course] = await db.select().from(courses).where(eq(courses.id, id));
    return course;
  };
  const save = (id: string, changes: CourseChanges, was: CourseSeen) =>
    updateCourse(db, unnamed(organisationId), id, changes, was);

  it('of the same field: one is stored, and every other is told', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const id = await aCourse();
      const titles = Array.from({ length: AT_ONCE }, (_, index) => `Title ${index}`);
      const results = await Promise.all(
        titles.map((title) => save(id, { title }, { title: 'Old' })),
      );
      const won = titles.filter((_, index) => results[index]?.status === 'updated');
      expect(won).toEqual([(await stored(id))?.title]);
      expect(results.filter(({ status }) => status === 'changed_meanwhile')).toHaveLength(
        AT_ONCE - 1,
      );
    }
  });

  it('of different fields: both are stored', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const id = await aCourse();
      const results = await Promise.all([
        save(id, { title: 'New' }, { title: 'Old' }),
        save(id, { description: 'About it' }, { description: null }),
      ]);
      expect(results.map(({ status }) => status)).toEqual(['updated', 'updated']);
      expect(await stored(id)).toMatchObject({ title: 'New', description: 'About it' });
    }
  });
});
