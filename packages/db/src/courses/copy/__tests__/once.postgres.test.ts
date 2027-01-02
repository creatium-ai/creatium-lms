import { setTimeout as sleep } from 'node:timers/promises';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { seedItem, seedModule, storedModules } from '../../../__tests__/module-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { deleteCourse } from '../../delete.js';
import { restoreCourse } from '../../restore.js';
import { addSampleCourse } from '../../sample.js';
import { copyCourse } from '../index.js';
import { madeBefore } from '../once.js';
import { pausedBeforeSecondRead } from './paused-read.js';

const { auditEvents, courses } = schema;
const url = process.env.TEST_POSTGRES_URL;
const KEY = crypto.randomUUID();

describe.runIf(url)('a copy asked for again while the first try still runs', () => {
  let real: RealPostgres;
  let db: TestDb;
  const sent: string[] = [];

  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'copy_once');
    const logger = { logQuery: (query: string) => void sent.push(query) };
    db = drizzle(real.pool, { schema, logger }) as unknown as TestDb;
  });
  afterAll(async () => {
    await real.close();
  });

  async function divided(org: string): Promise<string> {
    const changes = { kind: null, contentUrl: null, completionRule: null, hasModules: true };
    const courseId = await seedCourse(db, org, changes);
    const module = await seedModule(db, { organisationId: org, courseId });
    await seedItem(db, module, 0, { title: 'Find the exits' });
    return courseId;
  }

  async function waiting(count: number): Promise<void> {
    const locks = `select 1 from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'`;
    while ((await real.pool.query(locks)).rows.length < count) {
      await sleep(20);
    }
  }

  it('waits for the first, and answers with its copy', async () => {
    const org = await seedOrganisation(db);
    const courseId = await divided(org);
    const copy = () => copyCourse(db, unnamed(org), courseId, { key: KEY });
    const holder = await real.pool.connect();
    // No record can be written: the first copy stops with its course inserted and not committed.
    await holder.query('begin');
    await holder.query('lock table audit_events in exclusive mode');
    const first = copy();
    await waiting(1);
    const second = copy();
    await waiting(2);
    await holder.query('commit');
    holder.release();

    expect(await second).toEqual({ ...((await first) as object), isNew: false });
    expect(await db.$count(courses, eq(courses.organisationId, org))).toBe(2);
    expect(await db.$count(auditEvents, eq(auditEvents.organisationId, org))).toBe(1);
    const { id } = ((await second) as { course: { id: string } }).course;
    expect(await storedModules.modulesOf(db, id)).toHaveLength(1);
  });

  it.each([
    ['deleted', false, 'copy_deleted'],
    ['restored', true, { isNew: false }],
  ] as const)('a copy %s while it is looked for is answered as it is', async (_w, was, answer) => {
    const org = await seedOrganisation(db);
    const courseId = await divided(org);
    const actor = unnamed(org);
    const made = (await copyCourse(db, actor, courseId, { key: KEY })) as {
      course: { id: string };
    };
    const { id } = made.course;
    if (was) {
      await deleteCourse(db, actor, id);
    }
    const meanwhile = () => (was ? restoreCourse : deleteCourse)(db, actor, id);

    const found = await db.transaction((tx) =>
      madeBefore(pausedBeforeSecondRead(tx, meanwhile), actor, id),
    );

    expect(found).toEqual(typeof answer === 'string' ? answer : expect.objectContaining(answer));
  });

  // Two presses at the same instant can meet on either unique key of a course, not on the id alone.
  it('takes a taken id on any of its unique keys as made already', async () => {
    const org = await seedOrganisation(db);
    const courseId = await divided(org);
    sent.length = 0;
    await copyCourse(db, unnamed(org), courseId, { key: KEY });
    await addSampleCourse(db, unnamed(org), 'https://learn.example.org/start');

    const inserts = sent.filter((query) => query.startsWith('insert into "courses"'));
    expect(inserts).toHaveLength(2);
    for (const insert of inserts) {
      expect(insert).toContain('on conflict do nothing');
    }
  });
});
