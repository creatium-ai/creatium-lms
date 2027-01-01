import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hideItem, setHidden, setOpening } from '../../__tests__/course-item-seeds.js';
import { seedGroup, seedMember } from '../../__tests__/groups.js';
import { seedToolLessons } from '../../__tests__/lti-lesson-seeds.js';
import { seedLtiLearner, seedLtiTool, startedLaunch } from '../../__tests__/lti-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import {
  auditEvents,
  courseItems,
  courses,
  enrolments,
  ltiSubjects,
  ltiTools,
  users,
} from '../../schema.js';
import { readLtiRoster, type RosterAsk } from '../roster.js';

const DAY_MS = 86_400_000;
let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

interface Course {
  toolId: string;
  courseId: string;
}

const read = ({ toolId, courseId }: Course, ask: Partial<RosterAsk> = {}, organisationId = org) =>
  readLtiRoster(
    t.db,
    { toolId, organisationId },
    { courseId, limit: 100, requestId: 'request-1', ...ask },
  );

async function found(course: Course, ask: Partial<RosterAsk> = {}) {
  const page = await read(course, ask);
  if (page.status !== 'found') {
    throw new Error(`the roster was not read: ${page.status}`);
  }
  return page;
}
const emailsIn = async (course: Course) =>
  (await found(course)).people.map(({ email }) => email).sort();

async function enrol(courseId: string, more: Partial<typeof enrolments.$inferInsert> = {}) {
  const email = `${crypto.randomUUID()}@example.test`;
  const userId = await seedPerson(t.db, org, { status: 'active', displayName: 'Bo Reed', email });
  await t.db.insert(enrolments).values({ organisationId: org, userId, courseId, ...more });
  return { userId, email };
}

const allowed = () => seedLtiLearner(t.db, org, { roster: 'names' });
const lessonsAllowed = async () => {
  const lessons = await seedToolLessons(t.db, org);
  await t.db.update(ltiTools).set({ roster: 'names' }).where(eq(ltiTools.id, lessons.toolId));
  return lessons;
};

describe('what an admin chose for the tool', () => {
  it('is off for a new tool, which then reads nobody', async () => {
    const learner = await seedLtiLearner(t.db, org);
    expect(await read(learner)).toEqual({ status: 'off' });
  });

  it('ends at once when it is turned off, or the tool is removed', async () => {
    const learner = await allowed();
    const tool = eq(ltiTools.id, learner.toolId);
    expect((await read(learner)).status).toBe('found');
    await t.db.update(ltiTools).set({ roster: 'off' }).where(tool);
    expect(await read(learner)).toEqual({ status: 'off' });
    await t.db.update(ltiTools).set({ roster: 'emails', removedAt: new Date() }).where(tool);
    expect(await read(learner)).toEqual({ status: 'off' });
  });
});

describe('the courses it reads', () => {
  it('are those a lesson of which opens it, or which are the tool', async () => {
    const lessons = await lessonsAllowed();
    expect((await read(lessons)).status).toBe('found');
    expect((await read(await allowed())).status).toBe('found');
  });

  it('are no others: another course, another tool, another organisation', async () => {
    const mine = await allowed();
    const other = await allowed();
    const missing = { status: 'not_found' };
    expect(await read({ toolId: mine.toolId, courseId: other.courseId })).toEqual(missing);
    const elsewhere = await seedOrganisation(t.db);
    const theirs = await seedLtiTool(t.db, elsewhere, { roster: 'emails' });
    const asked = { toolId: theirs.id, courseId: mine.courseId };
    expect(await read(asked, {}, elsewhere)).toEqual(missing);
  });

  it('are not those where no learner can open it any more', async () => {
    const lessons = await lessonsAllowed();
    const [one, two] = lessons.items;
    await hideItem(t.db, one);
    expect((await read(lessons)).status).toBe('found');
    await setHidden(t.db, two);
    expect(await read(lessons)).toEqual({ status: 'not_found' });
    const draft = await allowed();
    await t.db.update(courses).set({ published: false }).where(eq(courses.id, draft.courseId));
    expect(await read(draft)).toEqual({ status: 'not_found' });
  });

  it('are not those of a lesson whose day has not come, for everyone or for one person', async () => {
    const lessons = await lessonsAllowed();
    const all = eq(courseItems.courseId, lessons.courseId);
    const old = await enrol(lessons.courseId, { createdAt: new Date(Date.now() - 3 * DAY_MS) });
    const fresh = await enrol(lessons.courseId);
    const both = await emailsIn(lessons);
    expect(both).toEqual(expect.arrayContaining([old.email, fresh.email]));
    await t.db.update(courseItems).set({ opensAfterDays: 2 }).where(all);
    const early = await emailsIn(lessons);
    expect([early.includes(old.email), early.includes(fresh.email)]).toEqual([true, false]);
    const tomorrow = { opensAt: new Date(Date.now() + DAY_MS), opensAfterDays: null };
    await t.db.update(courseItems).set(tomorrow).where(all);
    expect(await read(lessons)).toEqual({ status: 'not_found' });
  });

  it('can be asked for one lesson, which has to be one of its own', async () => {
    const lessons = await lessonsAllowed();
    const [one] = lessons.items;
    expect((await read(lessons, { resourceLinkId: one })).status).toBe('found');
    const unknown = { resourceLinkId: crypto.randomUUID() };
    expect(await read(lessons, unknown)).toEqual({ status: 'not_found' });
  });
});

describe('the people in it', () => {
  it('are those who can open the course now', async () => {
    const learner = await allowed();
    const [ada] = await t.db.select().from(users).where(eq(users.id, learner.userId));
    const bo = await enrol(learner.courseId);
    await enrol(learner.courseId, { removedAt: new Date() });
    await enrol(learner.courseId, { endsAt: new Date(Date.now() - 1000) });
    const left = await enrol(learner.courseId);
    const gone = { status: 'deactivated', deactivatedAt: new Date() } as const;
    await t.db.update(users).set(gone).where(eq(users.id, left.userId));
    expect(await emailsIn(learner)).toEqual([ada.email, bo.email].sort());
  });

  it('are only those its lessons open for', async () => {
    const lessons = await lessonsAllowed();
    const [one, two] = lessons.items;
    const inGroup = await enrol(lessons.courseId);
    await enrol(lessons.courseId);
    const groupId = await seedGroup(t.db, org);
    await seedMember(t.db, { organisationId: org, groupId, userId: inGroup.userId });
    await setOpening(t.db, one, { opensFor: { match: 'all', conditions: [{ group: groupId }] } });
    const emailsOf = async (ask: Partial<RosterAsk> = {}) =>
      (await found(lessons, ask)).people.map(({ email }) => email);
    expect(await emailsOf({ resourceLinkId: one })).toEqual([inGroup.email]);
    expect(await emailsOf({ resourceLinkId: two })).toHaveLength(3);
    expect(await emailsOf()).toHaveLength(3);
    await setOpening(t.db, two, { opensWhen: { match: 'all', conditions: [{ lesson: one }] } });
    // It waits for a lesson that is for the group only, which the others need not do.
    expect(await emailsOf({ resourceLinkId: two })).not.toContain(inGroup.email);
    expect(await emailsOf()).toHaveLength(3);
  });

  it('have the id of their launches, and one of their own before any launch', async () => {
    const learner = await allowed();
    const { subject } = await startedLaunch(t.db, learner);
    const bo = await enrol(learner.courseId);
    const first = await found(learner);
    expect(first.people.map((person) => person.subject)).toContain(subject);
    expect(await found(learner)).toEqual(first);
    const mine = and(eq(ltiSubjects.toolId, learner.toolId), eq(ltiSubjects.userId, bo.userId));
    const [row] = await t.db.select().from(ltiSubjects).where(mine);
    expect(first.people.find(({ email }) => email === bo.email)?.subject).toBe(row.subject);
  });

  it('come a page at a time, each once', async () => {
    const learner = await allowed();
    await enrol(learner.courseId);
    await enrol(learner.courseId);
    const first = await found(learner, { limit: 2 });
    expect([first.people.length, typeof first.next]).toEqual([2, 'string']);
    const last = await found(learner, { limit: 2, after: first.next });
    expect([last.people.length, last.next]).toEqual([1, undefined]);
    const all = [...first.people, ...last.people].map(({ email }) => email);
    expect(all.sort()).toEqual(await emailsIn(learner));
  });
});

describe('the audit log', () => {
  const recordsOf = (toolId: string) =>
    t.db.select().from(auditEvents).where(eq(auditEvents.targetId, toolId));

  it('says once a day which course a tool read, and nobody did it', async () => {
    const learner = await allowed();
    await found(learner);
    await found(learner);
    expect(await recordsOf(learner.toolId)).toEqual([
      expect.objectContaining({
        action: 'lti_tool.roster_read',
        actorId: null,
        requestId: 'request-1',
        details: { courseId: learner.courseId },
      }),
    ]);
  });

  it('has nothing of a read that was refused', async () => {
    const learner = await seedLtiLearner(t.db, org);
    await read(learner);
    expect(await recordsOf(learner.toolId)).toEqual([]);
  });
});
