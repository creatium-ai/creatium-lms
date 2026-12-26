import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { atTime } from '../../__tests__/clock.js';
import { seedEnrolment, stored, type SeededEnrolment } from '../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import { auditEvents } from '../../schema.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { markComplete, takeBackMark } from '../completion-mark.js';
import { listCourseLearners } from '../lists.js';
import { findMyCourse } from '../my-course.js';

const REASON = 'Attended the class on site';
const DAY_BEFORE = '2026-12-24';

let t: OpenTestDb;
let org: string;
let actor: AuditActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  actor = { id: await seedPerson(t.db, org), organisationId: org, requestId: null };
});

const mark = (who: SeededEnrolment, day: string) =>
  markComplete(t.db, actor, { ...who, day, reason: REASON });

const recordedDays = async () =>
  (
    await t.db
      .select({ details: auditEvents.details })
      .from(auditEvents)
      .where(eq(auditEvents.organisationId, org))
      .orderBy(asc(auditEvents.createdAt))
  ).map(({ details }) => (details as { day?: string }).day);

/** The day every reader is told: who reads the reports, and the learner. */
async function shownDays(who: SeededEnrolment) {
  const scope = wholeOrganisation(org);
  const page = await listCourseLearners(t.db, { scope, courseId: who.courseId, limit: 10 });
  const mine = await findMyCourse(t.db, who);
  return [
    page?.items[0].completionMark?.day,
    mine.status === 'found' ? mine.course.completedDay : undefined,
  ];
}

// Where the person who marks is, their day, the time it is then, and the instant that is kept.
describe.each([
  ['01:30 in India, a day ahead of UTC', '2026-12-26', '2026-12-25T20:00:00Z', undefined],
  ['noon in London', '2026-12-26', '2026-12-26T12:00:00Z', '2026-12-26T10:00:00Z'],
  [
    'the evening in Honolulu, a day behind',
    '2026-12-25',
    '2026-12-26T06:00:00Z',
    '2026-12-25T10:00:00Z',
  ],
])('a mark for today at %s', (_where, today, now, at) => {
  it('is kept and shown as that day, at a time that is not to come', async () => {
    const who = await seedEnrolment(t.db, org);
    await atTime(t.db, now, () => mark(who, today));
    expect(await stored.enrolment(t.db, who.id)).toMatchObject({
      completedDay: today,
      completedAt: new Date(at ?? now),
    });
    expect(await shownDays(who)).toEqual([today, today]);
  });

  it('changes nothing when it is sent again', async () => {
    const who = await seedEnrolment(t.db, org);
    await atTime(t.db, now, async () => {
      expect(await mark(who, today)).toMatchObject({ status: 'marked', changed: true });
      expect(await mark(who, today)).toMatchObject({ status: 'marked', changed: false });
    });
    expect(await recordedDays()).toEqual([today]);
  });

  it('is put right to an earlier day, with a record', async () => {
    const who = await seedEnrolment(t.db, org);
    const utcDay = now.slice(0, 10);
    const right = utcDay < today ? utcDay : DAY_BEFORE;
    await atTime(t.db, now, async () => {
      await mark(who, today);
      expect(await mark(who, right)).toMatchObject({ status: 'marked', changed: true });
    });
    expect(await stored.enrolment(t.db, who.id)).toMatchObject({
      completedDay: right,
      completedAt: new Date(`${right}T10:00:00Z`),
    });
    expect(await shownDays(who)).toEqual([right, right]);
    expect(await recordedDays()).toEqual([today, right]);
  });
});

it('goes with the mark when that is taken back', async () => {
  const who = await seedEnrolment(t.db, org);
  await mark(who, DAY_BEFORE);
  await takeBackMark(t.db, actor, who);
  expect(await stored.enrolment(t.db, who.id)).toMatchObject({ completedDay: null });
  expect(await shownDays(who)).toEqual([undefined, undefined]);
});
