import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setOpening } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { wholeOrganisation } from '../../../unit-scope.js';
import {
  addSessionDate,
  changeSessionDate,
  listSessionPeople,
  roomForLearner,
  roomForTrainer,
  type SessionDateValues,
} from '../index.js';
import { seedSession, type SeededSession } from './world.js';

const { enrolments, meetingServers, sessionDates, sessionSignUps } = schema;
let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  await t.db.insert(meetingServers).values({
    organisationId: org,
    provider: 'bigbluebutton',
    address: 'https://meet.example.test/bigbluebutton',
    sealedKey: 'sealed',
    sealedWith: 'k1',
  });
});
afterAll(() => t.close());

const MINUTE = 60 * 1000;
const inMinutes = (minutes: number) => new Date(Date.now() + minutes * MINUTE);
/** When a date of an hour starts, in minutes from now. */
const starts = (minutes: number) => ({
  startsAt: inMinutes(minutes),
  endsAt: inMinutes(minutes + 60),
});
const ROOM = { place: null, inMeetingRoom: true };

/** Someone with a place on a date in the room, which then starts at another time. */
async function placed(minutes: number, s?: SeededSession) {
  const session = s ?? (await seedSession(t.db, org));
  const dateId = await session.date(ROOM);
  await session.first.choose(dateId);
  await t.db.update(sessionDates).set(starts(minutes)).where(eq(sessionDates.id, dateId));
  return { s: session, dateId };
}
const enter = (s: SeededSession, dateId: string, who = s.first, enters = true) =>
  roomForLearner(t.db, {
    organisationId: org,
    userId: who.userId,
    attemptId: who.attemptId,
    dateId,
    enters,
  });
const joinedAt = async (dateId: string) =>
  (await t.db.select().from(sessionSignUps).where(eq(sessionSignUps.dateId, dateId)))[0].joinedAt;

describe('the room for a learner', () => {
  it.each([
    ['20 minutes before the start', 20, 'closed'],
    ['10 minutes before the start', 10, 'open'],
    ['while it goes on', -30, 'open'],
    ['after the end', -61, 'closed'],
  ])('%s', async (_when, minutes, status) => {
    const { s, dateId } = await placed(minutes);
    expect((await enter(s, dateId)).status).toBe(status);
    expect((await joinedAt(dateId)) !== null).toBe(status === 'open');
  });

  it('writes down the first time only, and nothing for a mere question', async () => {
    const { s, dateId } = await placed(5);
    await enter(s, dateId, s.first, false);
    expect(await joinedAt(dateId)).toBeNull();
    await enter(s, dateId);
    const first = await joinedAt(dateId);
    expect(first).not.toBeNull();
    await enter(s, dateId);
    expect(await joinedAt(dateId)).toEqual(first);
  });

  it('is for nobody without a place, in another person’s name, or taken out of the course', async () => {
    const { s, dateId } = await placed(5);
    const stranger = await s.another();
    expect(await enter(s, dateId, stranger)).toEqual({ status: 'not_found' });
    const inHerName = { ...s.first, userId: stranger.userId };
    expect(await enter(s, dateId, inHerName)).toEqual({ status: 'not_found' });
    await t.db
      .update(enrolments)
      .set({ removedAt: new Date() })
      .where(eq(enrolments.id, s.first.enrolmentId));
    expect(await enter(s, dateId)).toEqual({ status: 'not_enrolled' });
  });

  it('is closed while the lesson opens later than it did', async () => {
    const { s, dateId } = await placed(5);
    await setOpening(t.db, s.itemId, { opensAfterDays: 1 });
    expect(await enter(s, dateId)).toEqual({ status: 'opens_after' });
    expect(await joinedAt(dateId)).toBeNull();
  });

  it('is not for someone who waits, nor for a date that is canceled or somewhere else', async () => {
    const { s, dateId } = await placed(5);
    const only = eq(sessionSignUps.dateId, dateId);
    await t.db.update(sessionSignUps).set({ state: 'waiting' }).where(only);
    expect(await enter(s, dateId)).toEqual({ status: 'not_found' });
    await t.db.update(sessionSignUps).set({ state: 'going' }).where(only);
    const date = eq(sessionDates.id, dateId);
    await t.db.update(sessionDates).set({ canceledAt: new Date() }).where(date);
    expect(await enter(s, dateId)).toEqual({ status: 'closed' });
    await t.db
      .update(sessionDates)
      .set({ canceledAt: null, place: 'Room 4', inMeetingRoom: false })
      .where(date);
    expect(await enter(s, dateId)).toEqual({ status: 'not_found' });
  });
});

describe('the room for a trainer', () => {
  const ask = (s: SeededSession, dateId: string, scope = wholeOrganisation(org)) =>
    roomForTrainer(t.db, { scope, courseId: s.courseId, dateId });

  it('opens at the same times, and needs nobody on the date', async () => {
    const s = await seedSession(t.db, org);
    const soon = await s.date({ ...ROOM, ...starts(10) });
    const later = await s.date({ ...ROOM, ...starts(20) });
    expect(await ask(s, soon)).toMatchObject({ status: 'open', room: { dateId: soon } });
    expect((await ask(s, later)).status).toBe('closed');
  });

  it('is for no other company, and for a team leader only with people of theirs on it', async () => {
    const { s, dateId } = await placed(5);
    const other = wholeOrganisation(await seedOrganisation(t.db));
    expect((await ask(s, dateId, other)).status).toBe('not_found');
    const noTeam = { organisationId: org, units: [] };
    expect((await ask(s, dateId, noTeam)).status).toBe('not_found');
  });
});

describe('planning a date in the room', () => {
  const values: SessionDateValues = {
    startsAt: inMinutes(3 * 24 * 60),
    endsAt: inMinutes(3 * 24 * 60 + 60),
    timeZone: 'Europe/Berlin',
    place: null,
    link: null,
    inMeetingRoom: true,
    places: null,
    leader: null,
  };
  const add = (organisationId: string, s: SeededSession, dateId: string) =>
    addSessionDate(t.db, unnamed(organisationId), {
      organisationId,
      courseId: s.courseId,
      itemId: s.itemId,
      dateId,
      values,
    });

  it('needs a meeting server of this company', async () => {
    const without = await seedOrganisation(t.db);
    const there = await seedSession(t.db, without);
    expect(await add(without, there, crypto.randomUUID())).toEqual({ status: 'no_room' });
    const s = await seedSession(t.db, org);
    expect((await add(org, s, crypto.randomUUID())).status).toBe('saved');
  });

  it('keeps the room when a change does not speak of it, and tells people when it is left', async () => {
    const s = await seedSession(t.db, org);
    const dateId = crypto.randomUUID();
    await add(org, s, dateId);
    await s.first.choose(dateId);
    const change = (revision: number, more: Partial<SessionDateValues>) =>
      changeSessionDate(t.db, unnamed(org), {
        ...{ organisationId: org, courseId: s.courseId, dateId, revision },
        values: { ...values, place: 'Room 4', ...more },
      });
    const inRoom = async () =>
      (await t.db.select().from(sessionDates).where(eq(sessionDates.id, dateId)))[0].inMeetingRoom;
    await change(0, { inMeetingRoom: undefined });
    expect(await inRoom()).toBe(true);
    const before = (await s.first.news()).length;
    await change(1, { inMeetingRoom: false });
    expect(await inRoom()).toBe(false);
    expect(await s.first.news()).toHaveLength(before + 1);
  });

  it('forgets who came early when the time changes', async () => {
    const { s, dateId } = await placed(5);
    await enter(s, dateId);
    await changeSessionDate(t.db, unnamed(org), {
      ...{ organisationId: org, courseId: s.courseId, dateId, revision: 0 },
      values,
    });
    expect(await joinedAt(dateId)).toBeNull();
  });
});

it('marks nobody who went in', async () => {
  const { s, dateId } = await placed(5);
  await enter(s, dateId);
  const of = { scope: s.scope, courseId: s.courseId, dateId, limit: 10 };
  const [person] = (await listSessionPeople(t.db, of)).items;
  expect(person.signUp.joinedAt).not.toBeNull();
  expect(person.signUp).toMatchObject({ mark: null, lessonDoneAt: null });
});
