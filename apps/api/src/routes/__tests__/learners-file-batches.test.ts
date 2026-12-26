import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CourseProgress, MAX_PAGE_SIZE } from '@open-lms/contracts';
import { listKeptResults, schema } from '@open-lms/db';
import { seedCourse, seedScormPackage } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { withScores } from '../reported-scores.js';

vi.mock('@open-lms/db', async (load) => {
  const db = await load<typeof import('@open-lms/db')>();
  return { ...db, listKeptResults: vi.fn(db.listKeptResults) };
});

const PEOPLE = 2 * MAX_PAGE_SIZE + 30;
const read = vi.mocked(listKeptResults);
const { listKeptResults: real } =
  await vi.importActual<typeof import('@open-lms/db')>('@open-lms/db');
const batches = (): number[] => read.mock.calls.map(([, , ids]) => ids.length);

let w: World;
let admin: Actor;
let course: string;

/** One person after the other, each with their own number as the name and as the points. */
async function seedPlayers(packageId: string): Promise<void> {
  await w.db.execute(`
    with person as (
      insert into users (organisation_id, email, display_name, status)
      select '${w.org}', 'p' || n || '@example.test', 'P' || n, 'active'
      from generate_series(1, ${PEOPLE}) n returning id, substr(display_name, 2)::int as n),
    enrolled as (
      insert into enrolments (organisation_id, user_id, course_id, created_at)
      select '${w.org}', id, '${course}', timestamptz '2026-01-01' + n * interval '1 minute'
      from person returning id, user_id),
    attempt as (
      insert into attempts (organisation_id, enrolment_id, number)
      select '${w.org}', id, 1 from enrolled returning id, enrolment_id)
    insert into scorm_attempts
      (attempt_id, organisation_id, package_id, launch_id, success, score_raw)
    select a.id, '${w.org}', '${packageId}', gen_random_uuid(), 'passed', p.n
    from attempt a join enrolled e on e.id = a.enrolment_id join person p on p.id = e.user_id`);
}

beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['admin']);
  course = await seedCourse(w.db, w.org);
  const { id } = await seedScormPackage(w.db, w.org, course);
  await seedPlayers(id);
});
afterAll(() => w.close());
beforeEach(() => {
  read.mockReset();
});

const file = (id = course) => admin.call('get', `/progress/courses/${id}/learners/export`);
const records = async () =>
  w.db
    .select()
    .from(schema.auditEvents)
    .where(eq(schema.auditEvents.action, 'course.learners_exported'));

describe('the scores of a file with many people', () => {
  it('are read for no more people at once than a page has, one read after the other', async () => {
    let reading = 0;
    let most = 0;
    read.mockImplementation(async (...asked) => {
      reading += 1;
      most = Math.max(most, reading);
      return real(...asked).finally(() => (reading -= 1));
    });
    expect((await file()).status).toBe(200);
    expect(Math.max(...batches())).toBeLessThanOrEqual(MAX_PAGE_SIZE);
    expect(batches().reduce((sum, size) => sum + size)).toBe(PEOPLE);
    expect(most).toBe(1);
  });

  it('stand beside the right people, in the order of the list, across the batches', async () => {
    const lines = (await file()).text.trimEnd().split('\r\n').slice(1);
    const cells = lines.map((line) => line.slice(1, -1).split('","'));
    expect(cells.map(([name, , , , , , , score]) => `${name}: ${score}`)).toEqual(
      Array.from({ length: PEOPLE }, (_, at) => {
        const points = at + 1;
        return `P${points}: ${points} ${points === 1 ? 'point' : 'points'}, passed`;
      }),
    );
  });

  it('are read once for a page of the list, however long it is', async () => {
    const path = `/progress/courses/${course}/learners?limit=${MAX_PAGE_SIZE}`;
    const { items } = CourseProgress.parse((await admin.call('get', path)).body);
    expect(items.map(({ scores }) => scores[0]?.raw)).toEqual(items.map((_, at) => at + 1));
    expect(batches()).toEqual([MAX_PAGE_SIZE]);
  });

  it('give no file and no record when a later read fails', async () => {
    const before = (await records()).length;
    read.mockImplementation((db, organisationId, ids) =>
      read.mock.calls.length > 1
        ? Promise.reject(new Error('the connection was lost'))
        : real(db, organisationId, ids),
    );
    const res = await file();
    expect(res.status).toBe(500);
    expect(res.headers['content-disposition']).toBeUndefined();
    expect(res.text).not.toContain('P1');
    expect(batches().length).toBe(2);
    expect(await records()).toHaveLength(before);
  });

  it('are not read at all for nobody', async () => {
    expect((await file(await seedCourse(w.db, w.org))).status).toBe(200);
    expect(await withScores(w.db, w.org, [])).toEqual([]);
    expect(batches()).toEqual([]);
  });
});
