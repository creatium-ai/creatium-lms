import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { copyCourse } from '../../copy/index.js';
import {
  addSessionDate,
  cancelSessionDate,
  changeSessionDate,
  courseSessions,
  type SessionDateValues,
} from '../index.js';
import { spokenTime } from '../tell.js';
import { seedSession, type SeededSession } from './world.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

const HOUR = 60 * 60 * 1000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR);
const VALUES: SessionDateValues = {
  startsAt: inHours(48),
  endsAt: inHours(50),
  timeZone: 'Asia/Kolkata',
  place: 'Room 2',
  link: null,
  places: 5,
  leader: 'Robin Example',
};

const actor = () => unnamed(org);
const of = (s: SeededSession, dateId: string) => ({
  organisationId: org,
  courseId: s.courseId,
  dateId,
});
const add = (s: SeededSession, dateId: string = crypto.randomUUID(), values = VALUES) =>
  addSessionDate(t.db, actor(), { ...of(s, dateId), itemId: s.itemId, values });
const change = (
  s: SeededSession,
  dateId: string,
  values: Partial<SessionDateValues>,
  revision = 0,
) =>
  changeSessionDate(t.db, actor(), {
    ...of(s, dateId),
    revision,
    values: { ...VALUES, ...values },
  });
const added = async (s: SeededSession, values = VALUES) => {
  const dateId = crypto.randomUUID();
  await add(s, dateId, values);
  return dateId;
};

describe('adding a date', () => {
  it('is done once for one press, and another date cannot take its id', async () => {
    const s = await seedSession(t.db, org);
    const dateId = crypto.randomUUID();
    expect(await add(s, dateId)).toEqual({ status: 'saved', dateId });
    expect(await add(s, dateId)).toEqual({ status: 'saved', dateId });
    expect(await add(s, dateId, { ...VALUES, place: 'Room 3' })).toEqual({ status: 'taken' });
    const [lesson] = (await courseSessions(t.db, s)) ?? [];
    expect(lesson.coming).toMatchObject([{ date: { id: dateId, ...VALUES }, going: 0 }]);
  });

  it('needs a start to come, and a session of this company', async () => {
    const s = await seedSession(t.db, org, ['Read this']);
    const early = { ...VALUES, startsAt: inHours(-1) };
    expect(await add(s, undefined, early)).toEqual({ status: 'past' });
    expect(await add({ ...s, itemId: s.items[1] })).toEqual({ status: 'not_found' });
    const stranger = await seedSession(t.db, await seedOrganisation(t.db));
    expect(await add(stranger)).toEqual({ status: 'not_found' });
    const gone = { published: false, deletedAt: new Date() };
    await t.db.update(schema.courses).set(gone).where(eq(schema.courses.id, s.courseId));
    expect(await add(s)).toEqual({ status: 'not_found' });
  });
});

describe('changing a date', () => {
  it('tells everyone on it of a new time or place, and nobody of more places', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await added(s, { ...VALUES, places: 1 });
    await s.first.choose(dateId);
    const second = await s.another();
    await second.choose(dateId, true);
    await change(s, dateId, { places: 1, startsAt: inHours(47) });
    await change(s, dateId, { places: 1, startsAt: VALUES.startsAt }, 1);
    await change(s, dateId, { places: 1, place: 'Room 9' }, 2);
    const news = [
      'New time for your session',
      'New time for your session',
      'New place for your session',
    ];
    expect([await s.first.news(), await second.news()]).toEqual([news, news]);
    await change(s, dateId, { places: 2, place: 'Room 9' }, 3);
    expect(await s.first.news()).toEqual(news);
    // And the one who waited has the new place.
    expect(await second.news()).toEqual([...news, 'You have a place']);
    expect(await s.line(dateId)).toMatchObject([{ state: 'going' }, { state: 'going' }]);
    const [lesson] = (await courseSessions(t.db, s)) ?? [];
    expect(lesson.coming).toMatchObject([{ going: 2, waiting: 0 }]);
  });

  it('takes nobody off it with fewer places', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await added(s);
    const second = await s.another();
    await s.first.choose(dateId);
    await second.choose(dateId);
    await change(s, dateId, { places: 1 });
    expect(await s.line(dateId)).toMatchObject([{ state: 'going' }, { state: 'going' }]);
    expect(await (await s.another()).choose(dateId)).toEqual({ status: 'full' });
  });

  it('of an author who did not see the last one is refused, unless it says the same', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await added(s);
    await change(s, dateId, { place: 'Room 9' });
    expect(await change(s, dateId, { place: 'Room 7' })).toEqual({ status: 'changed' });
    expect(await change(s, dateId, { place: 'Room 9' })).toMatchObject({ status: 'saved' });
  });

  it('ends with its start', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await added(s);
    await s.begin(dateId);
    expect(await change(s, dateId, {})).toEqual({ status: 'past' });
    expect(await cancelSessionDate(t.db, actor(), of(s, dateId))).toEqual({ status: 'past' });
  });
});

describe('canceling a date', () => {
  it('tells its people once, and they can choose another', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await added(s);
    // Later, because two dates of one time come in any order.
    const other = await added(s, { ...VALUES, startsAt: inHours(49) });
    await s.first.choose(dateId);
    await cancelSessionDate(t.db, actor(), of(s, dateId));
    await cancelSessionDate(t.db, actor(), of(s, dateId));
    expect(await s.first.news()).toEqual(['Your session is canceled']);
    expect(await s.first.read()).toMatchObject({
      dates: [{ date: { id: dateId, canceledAt: expect.any(Date) } }, { date: { id: other } }],
    });
    expect(await s.first.choose(other)).toMatchObject({ status: 'found' });
    expect(await change(s, dateId, {})).toEqual({ status: 'canceled' });
  });
});

it('records each change of a date for the course, with its lesson and start', async () => {
  const s = await seedSession(t.db, org);
  const dateId = await added(s);
  await change(s, dateId, { place: 'Room 9' });
  await cancelSessionDate(t.db, actor(), of(s, dateId));
  const events = await t.db
    .select({ action: schema.auditEvents.action, details: schema.auditEvents.details })
    .from(schema.auditEvents)
    .where(eq(schema.auditEvents.targetId, s.courseId));
  const details = { itemId: s.itemId, startsAt: VALUES.startsAt.toISOString() };
  const of3 = events.filter(({ action }) => action.startsWith('course.session_date_'));
  expect(of3.map(({ action }) => action.slice('course.session_date_'.length)).sort()).toEqual([
    'added',
    'canceled',
    'changed',
  ]);
  expect(of3.map((event) => event.details)).toEqual([details, details, details]);
});

it('copies a course with its dates to come, and nobody who signed up', async () => {
  const s = await seedSession(t.db, org);
  const dateId = await added(s);
  await s.first.choose(dateId);
  await s.date({ inHours: -5 });
  await s.date({ canceledAt: new Date() });
  const copied = await copyCourse(t.db, actor(), s.courseId);
  if (typeof copied !== 'object') {
    throw new Error('not copied');
  }
  const [lesson] = (await courseSessions(t.db, { ...s, courseId: copied.course.id })) ?? [];
  expect(lesson).toMatchObject({
    title: 'Meet the trainer',
    coming: [{ date: VALUES, going: 0, waiting: 0 }],
    past: [],
  });
  expect(lesson.coming[0].date.id).not.toBe(dateId);
});

it('says the time in the zone it was planned in, and names that zone', () => {
  const startsAt = new Date('2027-07-06T07:30:00Z');
  expect(spokenTime({ startsAt, timeZone: 'Europe/Berlin' })).toBe('Tue, Jul 6, 9:30 AM GMT+2');
});
