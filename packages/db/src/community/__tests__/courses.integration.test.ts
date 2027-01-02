import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openTestDb, type TestDb } from '../../__tests__/test-db.js';
import { copyCourse } from '../../courses/index.js';
import {
  auditEvents,
  communityCourses,
  courses,
  enrolments,
  roleAssignments,
} from '../../schema.js';
import {
  closeCommunityPost,
  closeCommunityReports,
  communityCourse,
  type CommunityMe,
  createCommunityReply,
  deleteCommunityPost,
  editCommunityPost,
  getCourseDiscussion,
  listCommunityPosts,
  listCommunityReports,
  PINNED,
  pinCommunityPost,
  pinnedCommunityPosts,
  readCommunityPost,
  removeCommunityPost,
  reportCommunityPost,
  updateCommunitySettings,
  updateCourseDiscussion,
} from '../index.js';
import {
  actionsOf,
  bellOf,
  company,
  COURSE_RULE,
  PAGE,
  posted,
  replied,
  RULES,
  RUNS,
  withCourse,
} from './seeds.js';

let db: TestDb;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await openTestDb());
});
afterAll(() => close());

type Place = Awaited<ReturnType<typeof withCourse>>;
const WORDS = 'How warm?';
const inCourse = ({ courseId }: Place, who: CommunityMe) =>
  posted(db, who, 'Ovens', WORDS, courseId);
const listed = async (who: CommunityMe, courseId?: string) =>
  (await listCommunityPosts(db, who, { ...PAGE, courseId })).map(({ id }) => id);
const ofAna = ({ ana, courseId }: Place) =>
  and(eq(enrolments.userId, ana.id), eq(enrolments.courseId, courseId));
const turn = ({ author, courseId }: Place, enabled: boolean, version: number) =>
  updateCourseDiscussion(db, author, COURSE_RULE, { courseId, enabled, version });

/** Nothing of the post is there for this person, in any way in. */
async function expectClosed(who: CommunityMe, { courseId }: Place, id: string): Promise<void> {
  expect(await communityCourse(db, who, courseId)).toBeUndefined();
  expect(await listed(who, courseId)).toEqual([]);
  expect(await readCommunityPost(db, who, { id, ...PAGE })).toBeUndefined();
  const reply = { id: crypto.randomUUID(), postId: id, text: 'Hello' };
  expect(await createCommunityReply(db, who, reply)).toBe('not_found');
  expect(await reportCommunityPost(db, who, id)).toBe('not_found');
  await expect(posted(db, who, 'Mine', 'Words', courseId)).rejects.toThrow('not_found');
}

describe('the space of a course', () => {
  it('is for its people and those who run courses, and apart from the company', async () => {
    const place = await withCourse(db);
    const { ana, ben, tia, courseId } = place;
    const everybody = await posted(db, ana);
    const id = await inCourse(place, ana);
    await replied(db, ben, id);
    await replied(db, tia, id);
    expect(await listed(tia, courseId)).toEqual([id]);
    expect(await listed(ben, courseId)).toEqual([id]);
    expect(await listed(ben)).toEqual([everybody]);
    const open = await readCommunityPost(db, tia, { id, ...PAGE });
    expect(open).toMatchObject({ replies: 2, course: { id: courseId, title: 'Baking' } });
    expect(await readCommunityPost(db, ben, { id: everybody, ...PAGE })).toMatchObject({
      course: null,
    });
  });

  it('is closed to everybody else, also in a search', async () => {
    const place = await withCourse(db);
    const id = await inCourse(place, place.ana);
    const { ana: stranger } = await company(db);
    await expectClosed(place.cleo, place, id);
    await expectClosed({ ...stranger, courseRule: COURSE_RULE, runsCourses: true }, place, id);
    expect(await listCommunityPosts(db, place.cleo, { ...PAGE, search: 'warm' })).toEqual([]);
  });

  it.each([
    ['taken out', { removedAt: new Date() }],
    ['out of time', { endsAt: new Date(Date.now() - 1000) }],
  ])('closes for somebody who is %s, also for their own posts', async (_what, change) => {
    const place = await withCourse(db);
    const id = await inCourse(place, place.ana);
    await db.update(enrolments).set(change).where(ofAna(place));
    await expectClosed(place.ana, place, id);
    const edit = { id, text: 'Changed', version: 1 };
    expect(await editCommunityPost(db, place.ana, edit)).toBe('not_found');
    expect(await deleteCommunityPost(db, place.ana, id)).toBe(false);
    expect(await listed(place.ben, place.courseId)).toEqual([id]);
  });

  it('goes with the course: a draft is for those who run it, a deleted one for nobody', async () => {
    const place = await withCourse(db);
    const { courseId, ana, tia } = place;
    const id = await inCourse(place, ana);
    await db.update(courses).set({ published: false }).where(eq(courses.id, courseId));
    await expectClosed(ana, place, id);
    expect(await listed(tia, courseId)).toEqual([id]);
    await db.update(courses).set({ deletedAt: new Date() }).where(eq(courses.id, courseId));
    await expectClosed(tia, place, id);
  });

  it('asks again inside the change whether somebody still runs courses', async () => {
    const place = await withCourse(db);
    const id = await inCourse(place, place.ana);
    await db.delete(roleAssignments).where(eq(roleAssignments.userId, place.tia.id));
    const reply = { id: crypto.randomUUID(), postId: id, text: 'Hello' };
    expect(await createCommunityReply(db, place.tia, reply)).toBe('not_found');
    expect(await removeCommunityPost(db, place.author, RUNS, id)).toBe('not_allowed');
  });
});

describe('a new reply in a course', () => {
  it('tells only the writers who can still read it', async () => {
    const place = await withCourse(db);
    const { ana, ben, tia } = place;
    const id = await inCourse(place, ana);
    await replied(db, tia, id);
    await db.update(enrolments).set({ removedAt: new Date() }).where(ofAna(place));
    await replied(db, ben, id);
    // The one from before she was taken out leads nowhere any more.
    expect(await bellOf(db, ana)).toMatchObject([{ postId: undefined }]);
    expect(await bellOf(db, tia)).toMatchObject([{ postId: id, opened: false }]);
    await db.delete(roleAssignments).where(eq(roleAssignments.userId, tia.id));
    const other = await inCourse(place, ben);
    await db.update(enrolments).set({ removedAt: null }).where(ofAna(place));
    await replied(db, ana, other);
    expect(await bellOf(db, ben)).toMatchObject([{ postId: other }]);
    expect(await bellOf(db, { ...tia, runsCourses: false })).toMatchObject([{ postId: undefined }]);
  });
});

describe('who runs a space', () => {
  it('needs the right for that space', async () => {
    const place = await withCourse(db);
    const { admin, author, ana } = place;
    const [mine, everybody] = [await inCourse(place, ana), await posted(db, ana)];
    const courseOnly = { courses: COURSE_RULE };
    expect(await removeCommunityPost(db, author, courseOnly, everybody)).toBe('not_allowed');
    // The role is there, but this sign-in did not prove a code for it.
    expect(await removeCommunityPost(db, admin, courseOnly, everybody)).toBe('not_allowed');
    expect(await removeCommunityPost(db, admin, {}, mine)).toBe('not_allowed');
    expect(await removeCommunityPost(db, author, courseOnly, mine)).toBe('done');
    expect(await removeCommunityPost(db, admin, RUNS, everybody)).toBe('done');
  });

  it('pins three in each space, and finds the reports of that space', async () => {
    const place = await withCourse(db);
    const { author, admin, ana, ben, tia, courseId } = place;
    for (let i = 0; i < PINNED; i += 1) {
      const id = await inCourse(place, i === 0 ? tia : ben);
      expect(await pinCommunityPost(db, author, RUNS, { id, pinned: true })).toBe('done');
    }
    const [last, everybody] = [await inCourse(place, ana), await posted(db, ana)];
    expect(await pinCommunityPost(db, author, RUNS, { id: last, pinned: true })).toBe('full');
    expect(await pinCommunityPost(db, admin, RUNS, { id: everybody, pinned: true })).toBe('done');
    expect(await pinnedCommunityPosts(db, ben, courseId)).toHaveLength(PINNED);
    expect(await pinnedCommunityPosts(db, ben)).toMatchObject([{ id: everybody }]);

    await reportCommunityPost(db, ben, last);
    await reportCommunityPost(db, ben, everybody);
    expect(await listCommunityReports(db, tia, courseId)).toMatchObject([{ id: last }]);
    expect(await listCommunityReports(db, admin)).toMatchObject([{ id: everybody }]);
  });
});

it('what is done in the space of a course is on record under that course', async () => {
  const place = await withCourse(db);
  const { organisationId, author, admin, ana, ben, courseId } = place;
  const [id, everybody] = [await inCourse(place, ana), await posted(db, ana)];
  await reportCommunityPost(db, ben, id);
  await closeCommunityReports(db, author, RUNS, id);
  for (const on of [true, false]) {
    await pinCommunityPost(db, author, RUNS, { id, pinned: on });
    await closeCommunityPost(db, author, RUNS, { id, closed: on });
  }
  await removeCommunityPost(db, author, RUNS, id);
  await removeCommunityPost(db, admin, RUNS, everybody);
  const { action, targetType, targetId, details } = auditEvents;
  const rows = await db
    .select({ action, targetType, targetId, details })
    .from(auditEvents)
    .where(eq(auditEvents.organisationId, organisationId));
  const of = (type: string) => rows.filter((row) => row.targetType === type);
  const did = ['post_closed', 'post_opened', 'post_pinned', 'post_removed', 'post_unpinned'];
  const names = [...did, 'reports_closed'].map((name) => `community.course_${name}`);
  expect(
    of('course')
      .map((row) => row.action)
      .sort(),
  ).toEqual(names);
  expect(of('course').every((row) => row.targetId === courseId)).toBe(true);
  // Nothing says who wrote it, or what.
  expect(rows.every((row) => JSON.stringify(row.details) === '{}')).toBe(true);
  expect(of('organisation')).toMatchObject([
    { action: 'community.post_removed', targetId: organisationId },
  ]);
});

describe('the switch of a course', () => {
  it('is on with Community, and hides the posts while it is off', async () => {
    const place = await withCourse(db);
    const { organisationId, ana, ben, tia, courseId } = place;
    const settings = () => getCourseDiscussion(db, organisationId, courseId);
    const id = await inCourse(place, ana);
    await replied(db, ben, id);
    expect(await settings()).toEqual({ enabled: true, version: 0 });
    expect(await turn(place, false, 0)).toMatchObject({ status: 'updated' });
    for (const who of [ana, tia]) {
      await expectClosed(who, place, id);
    }
    expect(await bellOf(db, ana)).toEqual([]);
    expect(await turn(place, true, 0)).toEqual({ status: 'conflict' });
    expect(await turn(place, false, 0)).toMatchObject({ settings: { version: 1 } });
    expect(await turn(place, true, 1)).toMatchObject({ settings: { enabled: true, version: 2 } });
    expect(await listed(ana, courseId)).toEqual([id]);
    const did = ['community.course_turned_off', 'community.course_turned_on'];
    expect((await actionsOf(db, organisationId)).sort()).toEqual(did);
  });

  it('is only there for a course of the company, with Community on, and who may', async () => {
    const place = await withCourse(db);
    const { organisationId, admin, courseId, ana } = place;
    const other = await withCourse(db);
    expect(await getCourseDiscussion(db, other.organisationId, courseId)).toBeUndefined();
    expect(await turn({ ...other, courseId }, false, 0)).toEqual({ status: 'not_found' });
    const asAna = { ...place, author: { ...ana, requestId: 'request' } };
    expect(await turn(asAna, false, 0)).toEqual({ status: 'not_allowed' });
    await updateCommunitySettings(db, admin, RULES, { enabled: false, version: 1 });
    expect(await getCourseDiscussion(db, organisationId, courseId)).toBeUndefined();
    expect(await turn(place, false, 0)).toEqual({ status: 'not_found' });
  });

  it('comes along with a copy of the course, and no post does', async () => {
    const place = await withCourse(db);
    const { author, courseId, tia } = place;
    await inCourse(place, tia);
    const made = await copyCourse(db, author, courseId);
    const copy = made && 'course' in made ? made.course.id : '';
    expect(await listed(tia, copy)).toEqual([]);
    const rows = (id: string) => db.$count(communityCourses, eq(communityCourses.courseId, id));
    expect(await rows(copy)).toBe(0);
    await turn(place, false, 0);
    const second = await copyCourse(db, author, courseId);
    const off = second && 'course' in second ? second.course.id : '';
    expect(await getCourseDiscussion(db, author.organisationId, off)).toEqual({
      ...{ enabled: false, version: 1 },
    });
  });
});
