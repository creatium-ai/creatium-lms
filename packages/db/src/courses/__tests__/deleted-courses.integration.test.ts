import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ENDED, OPEN, setEnd } from '../../__tests__/access-end.js';
import { LINK_CONTENT, seedCourse, seedEnrolment } from '../../__tests__/course-seeds.js';
import { seedRule } from '../../__tests__/enrolment-rules.js';
import { seedGroup } from '../../__tests__/groups.js';
import { seedLtiTool } from '../../__tests__/lti-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, seedPage } from '../../__tests__/page-seeds.js';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import { seedScormPackage } from '../../__tests__/scorm-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { seedCourseFile, seedVideo } from '../../__tests__/video-seeds.js';
import { type AuditActor } from '../../audit.js';
import * as schema from '../../schema.js';
import { findCourse, setPublished } from '../authoring.js';
import { NO_CONTENT } from '../content-values.js';
import { saveCoursePicture } from '../cover.js';
import { deleteCourse } from '../delete.js';
import { listDeletedCourses } from '../deleted-list.js';
import { enrol } from '../enrolments.js';
import { restoreCourse } from '../restore.js';

const {
  courses,
  enrolmentRules,
  enrolments,
  learningPathCourses,
  learningPaths,
  ltiTools,
  videos,
} = schema;

let t: OpenTestDb;
let org: string;
let author: AuditActor & { id: string };

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  author = await seedActor(t.db, org, 'author');
});

const seeded = (values: Parameters<typeof seedCourse>[2] = {}) => seedCourse(t.db, org, values);
const remove = (id: string) => deleteCourse(t.db, author, id);
const restore = (id: string) => restoreCourse(t.db, author, id);
const rowOf = async (id: string) =>
  (await t.db.select().from(courses).where(eq(courses.id, id)))[0];

/** All that hangs from a course, but for when it was changed last. */
async function contentsOf(id: string) {
  const tables = [
    schema.courseModules,
    schema.courseItems,
    schema.coursePictures,
    schema.scormPackages,
    videos,
  ];
  const { updatedAt: _changed, ...course } = await rowOf(id);
  const rows = await Promise.all(
    tables.map((table) =>
      t.db
        .select()
        .from(table as typeof videos)
        .where(eq((table as typeof videos).courseId, id)),
    ),
  );
  return { course, rows };
}

async function withEverything(): Promise<string> {
  const courseId = await seeded({ ...NO_CONTENT, category: 'Sales', published: false });
  const module = await seedModule(t.db, { organisationId: org, courseId });
  const packaged = await seedItem(t.db, module, 0);
  const { pageId } = await seedPage(t.db, org);
  await seedItem(t.db, module, 1, { ...PAGE_ITEM, pageId });
  await seedScormPackage(t.db, org, courseId, { target: { itemId: packaged } });
  const picture = { contentType: 'image/png', bytes: Buffer.from('x') } as const;
  await saveCoursePicture(t.db, author, courseId, picture);
  return courseId;
}

describe('a deleted course', () => {
  it('is found by nobody, and its row says who deleted it', async () => {
    const id = await seeded();
    expect(await remove(id)).toBe('deleted');
    expect(await findCourse(t.db, org, id)).toBeUndefined();
    const row = await rowOf(id);
    expect(row).toMatchObject({ published: false, deletedBy: author.id });
    expect(row.deletedAt).toBeInstanceOf(Date);
  });

  it('cannot be deleted again, published or given to someone', async () => {
    const id = await seeded();
    const { userId } = await seedEnrolment(t.db, org);
    await remove(id);
    expect(await remove(id)).toBe('not_found');
    expect(await setPublished(t.db, author, id, true)).toEqual({ status: 'not_found' });
    expect(await enrol(t.db, { organisationId: org, courseId: id, userId })).toEqual({
      status: 'course_not_found',
    });
  });

  it('is not one that somebody is in, also when their access has ended', async () => {
    const { userId, courseId } = await seedEnrolment(t.db, org);
    await setEnd(t.db, { userId, courseId }, ENDED);
    expect(await remove(courseId)).toBe('has_enrolments');
    expect(await rowOf(courseId)).toMatchObject({ deletedAt: null });
  });

  it('stays a draft whatever is written to it, also by a server from before', async () => {
    const id = await seeded();
    await remove(id);
    const publishing = t.db.update(courses).set({ published: true }).where(eq(courses.id, id));
    await expect(publishing).rejects.toMatchObject({
      cause: { constraint: 'courses_deleted_is_draft' },
    });
  });

  it('leaves its rules and paths, and the log says which', async () => {
    const id = await seeded({ title: 'Fire safety' });
    const group = await seedGroup(t.db, org);
    await seedRule(t.db, org, id, { kind: 'group', groupId: group });
    const [path] = await t.db
      .insert(learningPaths)
      .values({ organisationId: org, title: 'Path' })
      .returning();
    const place = { organisationId: org, pathId: path.id, courseId: id, position: 0 };
    await t.db.insert(learningPathCourses).values(place);
    const [{ id: ruleId }] = await t.db
      .select()
      .from(enrolmentRules)
      .where(eq(enrolmentRules.courseId, id));

    expect(await remove(id)).toBe('deleted');
    expect(await t.db.$count(enrolmentRules, eq(enrolmentRules.courseId, id))).toBe(0);
    expect(await t.db.$count(learningPathCourses, eq(learningPathCourses.courseId, id))).toBe(0);
    const [{ action, actorId, details }] = await auditAbout(t.db, id);
    expect({ action, actorId, details }).toEqual({
      action: 'course.deleted',
      actorId: author.id,
      details: { name: 'Fire safety', ruleIds: [ruleId], pathIds: [path.id] },
    });
    expect(await restore(id)).toMatchObject({
      status: 'restored',
      lost: { enrolmentRules: 1, learningPaths: 1 },
    });
  });

  it('hands an unfinished upload to the sweep, and keeps a file it plays', async () => {
    const id = await seeded();
    const played = await seedCourseFile(t.db, org, id);
    const open = await seedVideo(t.db, org, id);
    await remove(id);
    const stateOf = async (videoId: string) =>
      (await t.db.select().from(videos).where(eq(videos.id, videoId)))[0].state;
    expect(await stateOf(open.id)).toBe('deleting');
    expect(await stateOf(played.id)).toBe('ready');
  });
});

describe('a restored course', () => {
  it('is a draft with the same id and all that was in it', async () => {
    const id = await withEverything();
    const before = await contentsOf(id);
    expect(before.rows.map(({ length }) => length)).toEqual([1, 2, 1, 1, 0]);
    await remove(id);
    expect(await restore(id)).toMatchObject({ status: 'restored', course: { id } });
    expect(await contentsOf(id)).toEqual(before);
    expect(await findCourse(t.db, org, id)).toMatchObject({ category: 'Sales', published: false });
  });

  it('is a draft, too, when it was published', async () => {
    const id = await seeded({ published: true });
    await remove(id);
    await restore(id);
    expect(await rowOf(id)).toMatchObject({ published: false, deletedAt: null, deletedBy: null });
    expect((await auditAbout(t.db, id)).map(({ action }) => action)).toEqual([
      'course.deleted',
      'course.restored',
    ]);
  });

  // Only an API older than this enrolls someone in a deleted course.
  it.each([
    ['that is over', ENDED],
    ['that is still to come', OPEN],
    ['that nobody set', null],
  ])('keeps the end of access of each person in it, one %s', async (_what, minutes) => {
    const id = await seeded();
    const userId = await seedPerson(t.db, org);
    await remove(id);
    await t.db.insert(enrolments).values({ organisationId: org, userId, courseId: id });
    await setEnd(t.db, { userId, courseId: id }, minutes);
    const theirs = () => t.db.select().from(enrolments).where(eq(enrolments.courseId, id));
    const before = await theirs();
    expect(await restore(id)).toMatchObject({ status: 'restored' });
    expect(await theirs()).toEqual(before);
  });

  it('is there only once: a second restore finds no deleted course', async () => {
    const id = await seeded();
    expect(await restore(id)).toEqual({ status: 'not_found' });
    await remove(id);
    await restore(id);
    expect(await restore(id)).toEqual({ status: 'not_found' });
  });

  it('is not there for another organisation', async () => {
    const id = await seeded();
    await remove(id);
    const stranger = await seedActor(t.db, await seedOrganisation(t.db), 'author');
    expect(await restoreCourse(t.db, stranger, id)).toEqual({ status: 'not_found' });
  });

  it('has nothing to open when its LTI tool was removed meanwhile, and keeps one that is there', async () => {
    const lti = { kind: 'lti', completionRule: 'tool_reports', contentUrl: 'https://t.test' };
    const [kept, removed] = [await seedLtiTool(t.db, org), await seedLtiTool(t.db, org)];
    const all = [kept, removed].map(({ id: ltiToolId }) =>
      seeded({ ...LINK_CONTENT, ...lti, ltiToolId } as Parameters<typeof seedCourse>[2]),
    );
    const [first, second] = await Promise.all(all);
    await remove(first);
    await remove(second);
    await t.db.update(ltiTools).set({ removedAt: new Date() }).where(eq(ltiTools.id, removed.id));
    expect(await restore(first)).toMatchObject({
      course: { kind: 'lti', ltiToolId: kept.id },
      toolRemoved: false,
    });
    expect(await restore(second)).toMatchObject({
      course: { kind: null, ltiToolId: null },
      toolRemoved: true,
    });
  });
});

describe('the list of deleted courses', () => {
  const list = (more: object = {}) =>
    listDeletedCourses(t.db, { organisationId: org, mayReadPeople: true, limit: 10, ...more });

  it('has the last one first, with who deleted it and until when it is kept', async () => {
    const [first, second] = [await seeded({ title: 'First' }), await withEverything()];
    await seeded({ title: 'Still there' });
    const isAuthor = eq(schema.users.id, author.id);
    await t.db.update(schema.users).set({ displayName: 'Ann' }).where(isAuthor);
    await remove(first);
    await remove(second);
    const { items } = await list();
    expect(items.map(({ id }) => id)).toEqual([second, first]);
    expect((await list({ mayReadPeople: false })).items[0]).toMatchObject({ deletedBy: 'Ann' });
    expect(items[0]).toMatchObject({ deletedBy: 'Ann', moduleCounts: { modules: 1, items: 2 } });
    const days = (items[0].keptUntil.getTime() - items[0].deletedAt.getTime()) / 86_400_000;
    expect(days).toBe(30);
  });

  it('tells who deleted it by the address when they have no name, to who may see people', async () => {
    const courseId = await seeded();
    const nameless = await seedActor(t.db, org, 'author');
    const [{ email }] = await t.db
      .update(schema.users)
      .set({ displayName: null })
      .where(eq(schema.users.id, nameless.id))
      .returning();
    expect(email).toMatch(/@/);
    await deleteCourse(t.db, nameless, courseId);
    expect((await list()).items[0]).toMatchObject({ id: courseId, deletedBy: email });
    const others = await list({ mayReadPeople: false });
    expect(others.items[0]).toMatchObject({ id: courseId, deletedBy: null });
  });

  // Each person who goes is taken out of the courses they deleted, by the database.
  it('finds the courses that someone deleted without a look at all of them', async () => {
    const plan = await t.db.transaction(async (tx) => {
      await tx.execute(sql`set local enable_seqscan = off`);
      return tx.execute(sql`explain update courses set deleted_by = null
        where deleted_by = ${author.id}`);
    });
    expect(JSON.stringify(plan.rows)).toContain('courses_deleted_by');
  });

  it('goes on page by page, and finds words of a title', async () => {
    const ids: string[] = [];
    for (const title of ['One', 'Two', 'Three']) {
      const id = await seeded({ title });
      await remove(id);
      ids.unshift(id);
    }
    const first = await list({ limit: 2 });
    const second = await list({ limit: 2, after: first.next });
    expect([...first.items, ...second.items].map(({ id }) => id)).toEqual(ids);
    expect(second.next).toBeNull();
    expect((await list({ search: 'tw' })).items.map(({ title }) => title)).toEqual(['Two']);
  });
});
