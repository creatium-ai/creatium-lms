import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CourseSessions,
  ErrorBody,
  ItemLaunchResponse,
  MyOutline,
  MySessions,
  SessionPeople,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  seedCourse,
  seedItem,
  seedModule,
  seedSessionDate,
  seedUnit,
  SESSION_ITEM,
} from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const EMPTY = { kind: null, contentUrl: null, completionRule: null, hasModules: true };
const DATE = {
  startsAt: '2090-05-04T08:00:00.000Z',
  endsAt: '2090-05-04T10:00:00.000Z',
  timeZone: 'Europe/Berlin',
  place: 'Room 5',
  link: 'https://meet.example.test/plan',
  places: 1,
  leader: 'Robin Vale',
};

let w: World;
let author: Actor;

beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

const codeOf = (res: { status: number; body: unknown }) => [
  res.status,
  ErrorBody.parse(res.body).error.code,
];

async function sessionCourse() {
  const courseId = await seedCourse(w.db, w.org, EMPTY);
  const module = await seedModule(w.db, { organisationId: w.org, courseId });
  const itemId = await seedItem(w.db, module, 0, SESSION_ITEM);
  const add = (date: object = {}) =>
    author.call('post', `/courses/${courseId}/sessions/${itemId}/dates`, {
      id: randomUUID(),
      ...DATE,
      ...date,
    });
  const dates = `/courses/${courseId}/session-dates`;
  return { courseId, itemId, add, dates };
}
type Course = Awaited<ReturnType<typeof sessionCourse>>;

/** Someone in the course who opened the lesson, and where their dates are. */
async function learnerIn({ courseId, itemId }: Course) {
  const who = await w.actor();
  const learner = { organisationId: w.org, userId: who.id, courseId };
  await w.db.insert(schema.enrolments).values(learner);
  const launched = await who.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
  const { attempt, content } = ItemLaunchResponse.parse(launched.body);
  const path = `/me/attempts/${attempt.attemptId}/sessions`;
  const choose = (dateId: string | null, more = {}) => who.call('put', path, { dateId, ...more });
  const seen = async () => MySessions.parse((await who.call('get', path)).body);
  return { who, content, path, choose, seen };
}

const idOf = (res: { body: unknown }) => (res.body as { id: string }).id;

describe('the dates of a classroom session', () => {
  it('are added, changed once per revision, and canceled by who works on the course', async () => {
    const course = await sessionCourse();
    const id = idOf(await course.add());
    const changed = { revision: 0, ...DATE, place: 'Room 6' };
    expect((await author.call('put', `${course.dates}/${id}`, changed)).status).toBe(200);
    // Sent twice, as after a lost answer, it is one change. Another one has to know of the first.
    expect((await author.call('put', `${course.dates}/${id}`, changed)).status).toBe(200);
    const late = { ...changed, place: 'Room 7' };
    expect(codeOf(await author.call('put', `${course.dates}/${id}`, late))).toEqual([
      409,
      'conflict',
    ]);
    expect((await author.call('post', `${course.dates}/${id}/cancel`)).status).toBe(200);
    const list = await author.call('get', `/courses/${course.courseId}/sessions`);
    expect(CourseSessions.parse(list.body)).toMatchObject({
      canPlan: true,
      canSeePeople: false,
      canMark: false,
      lessons: [{ coming: [{ id, place: 'Room 6', canceled: true, going: 0 }], past: [] }],
    });
  });

  it.each([
    ['in the past', { startsAt: '2020-05-04T08:00:00Z', endsAt: '2020-05-04T09:00:00Z' }, 409],
    ['that ends before it starts', { endsAt: '2090-05-04T07:00:00Z' }, 400],
    ['nowhere', { place: null, link: null }, 400],
    ['with a link that is not https', { link: 'http://meet.example.test' }, 400],
    ['in a time zone nobody has', { timeZone: 'Moon/Base' }, 400],
  ])('are refused %s', async (_what, date, status) => {
    expect((await (await sessionCourse()).add(date)).status).toBe(status);
  });

  it('are planned by nobody who only sees progress', async () => {
    const course = await sessionCourse();
    const manager = await w.actor(['manager']);
    const path = `/courses/${course.courseId}/sessions`;
    const sent = { id: randomUUID(), ...DATE };
    const refused = await manager.call('post', `${path}/${course.itemId}/dates`, sent);
    expect(codeOf(refused)).toEqual([403, 'forbidden']);
    expect(CourseSessions.parse((await manager.call('get', path)).body)).toMatchObject({
      canPlan: false,
      canSeePeople: true,
      canMark: true,
    });
  });
});

describe('a learner', () => {
  it('takes the last place, and the next one waits and moves up', async () => {
    const course = await sessionCourse();
    const id = idOf(await course.add());
    const [first, second] = [await learnerIn(course), await learnerIn(course)];
    expect(first.content).toEqual({ kind: 'session' });
    expect(await first.seen()).toMatchObject({
      dates: [{ id, online: true, link: null, placesLeft: 1, mine: null }],
      canChoose: true,
    });
    expect(MySessions.parse((await first.choose(id)).body).dates[0]).toMatchObject({
      link: DATE.link,
      placesLeft: 0,
      mine: { state: 'going', mark: null },
    });
    expect(codeOf(await second.choose(id))).toEqual([409, 'conflict']);
    expect(MySessions.parse((await second.choose(id, { waitlist: true })).body).dates[0]).toEqual(
      expect.objectContaining({ link: null, mine: { state: 'waiting', mark: null } }),
    );
    await first.choose(null);
    expect((await second.seen()).dates[0]).toMatchObject({ mine: { state: 'going' } });
  });

  it('keeps a place while they wait for another date, and can leave only the waitlist', async () => {
    const course = await sessionCourse();
    const [full, open] = [idOf(await course.add()), idOf(await course.add({ places: 3 }))];
    const [first, second] = [await learnerIn(course), await learnerIn(course)];
    await first.choose(full);
    await second.choose(open);
    const states = async () => (await second.seen()).dates.map(({ id, mine }) => [id, mine?.state]);
    await second.choose(full, { waitlist: true });
    expect(new Map((await states()) as [string, string][])).toEqual(
      new Map([
        [full, 'waiting'],
        [open, 'going'],
      ]),
    );
    await second.choose(null, { leaves: full });
    expect(Object.fromEntries(await states())).toEqual({ [full]: undefined, [open]: 'going' });
  });

  it('has a file for a calendar with a place, and none without', async () => {
    const course = await sessionCourse();
    const id = idOf(await course.add());
    const [first, second] = [await learnerIn(course), await learnerIn(course)];
    await first.choose(id);
    await second.choose(id, { waitlist: true });
    const file = await first.who.call('get', `${first.path}/${id}/calendar`);
    expect([file.status, file.headers['content-type']]).toEqual([
      200,
      'text/calendar; charset=utf-8',
    ]);
    expect(file.text).toContain('DTSTART:20900504T080000Z');
    expect(file.text).toContain(`URL:${DATE.link}`);
    const none = [404, 'not_found'];
    expect(codeOf(await second.who.call('get', `${second.path}/${id}/calendar`))).toEqual(none);
    expect(codeOf(await second.who.call('get', `${first.path}/${id}/calendar`))).toEqual(none);
  });

  it('has nothing at the attempt of someone else', async () => {
    const course = await sessionCourse();
    const id = idOf(await course.add());
    const mine = await learnerIn(course);
    const other = await w.actor();
    expect(codeOf(await other.call('get', mine.path))).toEqual([404, 'not_found']);
    expect(codeOf(await other.call('put', mine.path, { dateId: id }))).toEqual([404, 'not_found']);
  });
});

describe('attendance', () => {
  /** Someone on a date that began an hour ago. */
  async function onPastDate() {
    const course = await sessionCourse();
    const learner = await learnerIn(course);
    const dateId = await seedSessionDate(w.db, { organisationId: w.org, itemId: course.itemId });
    await learner.choose(dateId);
    const now = Date.now();
    await w.db
      .update(schema.sessionDates)
      .set({ startsAt: new Date(now - 3_600_000), endsAt: new Date(now + 3_600_000) })
      .where(eq(schema.sessionDates.id, dateId));
    const date = `${course.dates}/${dateId}`;
    const people = async (who: Actor) =>
      SessionPeople.parse((await who.call('get', `${date}/people`)).body).items;
    const mark = (who: Actor, body: object) => who.call('post', `${date}/attendance`, body);
    const finished = async () => {
      const res = await learner.who.call('get', `/me/courses/${course.courseId}/outline`);
      return MyOutline.parse(res.body).modules[0].items[0].state;
    };
    return { ...learner, course, date, people, mark, finished };
  }

  it('completes the lesson when present, and not any more once changed', async () => {
    const { who, people, mark, finished } = await onPastDate();
    const trainer = await w.actor(['manager']);
    const [person] = await people(trainer);
    expect(person).toMatchObject({ learner: { id: who.id }, mark: null, canMark: true });
    expect((await mark(trainer, { mark: 'present' })).body).toEqual({ marked: 1 });
    expect(await finished()).toBe('completed');
    await mark(trainer, { signUpId: person.signUpId, mark: 'absent' });
    expect(await finished()).not.toBe('completed');
    expect((await people(trainer))[0].mark).toBe('absent');
  });

  it('is marked by a lead for their own team only', async () => {
    const { people, mark } = await onPastDate();
    const unit = await seedUnit(w.db, w.org);
    const lead = await w.actor();
    const role = { organisationId: w.org, userId: lead.id, orgUnitId: unit };
    await w.db.insert(schema.roleAssignments).values({ ...role, role: 'manager' });
    const [{ signUpId }] = await people(await w.actor(['manager']));
    expect(await people(lead)).toEqual([]);
    expect(codeOf(await mark(lead, { signUpId, mark: 'present' }))).toEqual([404, 'not_found']);
  });

  it('is not for an author who sees no progress: they have only the numbers', async () => {
    const { course, mark, date } = await onPastDate();
    const forbidden = [403, 'forbidden'];
    expect(codeOf(await author.call('get', `${date}/people`))).toEqual(forbidden);
    expect(codeOf(await mark(author, { mark: 'present' }))).toEqual(forbidden);
    const list = await author.call('get', `/courses/${course.courseId}/sessions`);
    expect(CourseSessions.parse(list.body).lessons).toMatchObject([
      { signedUp: 0, past: [{ going: 1, waiting: 0 }] },
    ]);
  });

  it('is read and never marked by an auditor', async () => {
    const { people, mark } = await onPastDate();
    const auditor = await w.actor(['auditor']);
    expect((await people(auditor)).map(({ canMark }) => canMark)).toEqual([false]);
    expect(codeOf(await mark(auditor, { mark: 'present' }))).toEqual([403, 'forbidden']);
  });
});
