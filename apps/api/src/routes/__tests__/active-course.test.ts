import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ErrorBody, MyCourseList } from '@open-lms/contracts';
import { removeEnrolment, schema, setPublished } from '@open-lms/db';
import { seedCourse, seedEnrolment, unnamed } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const PATH = '/me/active-course';
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

let w: World;

beforeAll(async () => {
  w = await openWorld();
});

afterAll(async () => {
  await w.close();
});

/** Enrols them in so many new courses, the oldest enrolment first. */
async function enrol(who: Actor, count = 1): Promise<string[]> {
  const made: string[] = [];
  for (let day = 1; day <= count; day += 1) {
    const courseId = await seedCourse(w.db, who.organisationId);
    const createdAt = new Date(Date.UTC(2026, 0, day));
    await w.db
      .insert(schema.enrolments)
      .values({ organisationId: who.organisationId, userId: who.id, courseId, createdAt });
    made.push(courseId);
  }
  return made;
}

const pick = (who: Actor, courseId: unknown) => who.call('put', PATH, { courseId });
const listOf = async (who: Actor, query = '') =>
  MyCourseList.parse((await who.call('get', `/me/courses${query}`)).body);
const activeOf = async (who: Actor) => (await listOf(who)).activeCourseId;
const pickedLines = (who: Actor) =>
  w.logLines().filter(({ msg, userId }) => msg === 'active course picked' && userId === who.id);

describe('PUT /me/active-course', () => {
  it('keeps the choice, and the list says it at the next read', async () => {
    const me = await w.actor();
    const [older, newer] = await enrol(me, 2);
    expect(await activeOf(me)).toBeNull();

    const saved = await pick(me, older);

    expect([saved.status, saved.body]).toEqual([200, { courseId: older }]);
    expect(await activeOf(me)).toBe(older);
    expect((await listOf(me)).items.map(({ course }) => course.id)).toEqual([newer, older]);
  });

  it('logs the choice with ids and nothing else', async () => {
    const me = await w.actor();
    const [courseId] = await enrol(me);
    await pick(me, courseId);
    const [line, ...more] = pickedLines(me);
    expect(more).toEqual([]);
    expect(line).toMatchObject({ level: 30, courseId });
    expect(JSON.stringify(line)).not.toContain('Course ');
  });

  it.each(['it_admin', 'author', 'auditor'] as const)(
    'works the same for the %s, for their own courses',
    async (role) => {
      const me = await w.actor([role]);
      const [courseId] = await enrol(me);
      expect((await pick(me, courseId)).status).toBe(200);
      expect(await activeOf(me)).toBe(courseId);
    },
  );

  it('answers the same for every course that is not mine to open, and saves none', async () => {
    const me = await w.actor();
    const [mine, taken, hidden] = await enrol(me, 3);
    await pick(me, mine);
    await removeEnrolment(w.db, { ...unnamed(w.org), userId: me.id, courseId: taken });
    await setPublished(w.db, unnamed(w.org), hidden, false);
    const [others, elsewhere] = [
      await seedEnrolment(w.db, w.org),
      await seedEnrolment(w.db, w.otherOrg),
    ];
    for (const courseId of [taken, hidden, others.courseId, elsewhere.courseId, UNKNOWN]) {
      const res = await pick(me, courseId);
      expect([res.status, ErrorBody.parse(res.body).error.code]).toEqual([404, 'not_found']);
    }
    expect(await activeOf(me)).toBe(mine);
    expect(pickedLines(me)).toHaveLength(1);
  });

  it('refuses a body that names a person, or no course', async () => {
    const me = await w.actor();
    const [courseId] = await enrol(me);
    for (const body of [{ courseId, userId: UNKNOWN }, { courseId: 'none' }, {}]) {
      expect((await me.call('put', PATH, body)).status).toBe(400);
    }
    expect(await activeOf(me)).toBeNull();
  });
});

describe('the active course in GET /me/courses', () => {
  it('is on the first page also when the course itself is on a later one', async () => {
    const me = await w.actor();
    const [oldest] = await enrol(me, 3);
    await pick(me, oldest);
    const first = await listOf(me, '?limit=2');
    expect(first.items.map(({ course }) => course.id)).not.toContain(oldest);
    expect(first.activeCourseId).toBe(oldest);
  });

  it('is left out of the later pages, which nobody opens the home on', async () => {
    const me = await w.actor();
    await enrol(me, 2);
    const { nextCursor } = await listOf(me, '?limit=1');
    expect(await listOf(me, `?limit=1&cursor=${nextCursor}`)).not.toHaveProperty('activeCourseId');
  });
});
