import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedActor } from '../../__tests__/people.js';
import { constraintOf, openTestDb, type TestDb } from '../../__tests__/test-db.js';
import { readPersonData } from '../../person-data/read.js';
import { communityReports, courses, enrolments, users } from '../../schema.js';
import {
  closeCommunityPost,
  closeCommunityReports,
  type CommunityMe,
  createCommunityPost,
  createCommunityReply,
  deleteCommunityPost,
  editCommunityPost,
  listCommunityPosts,
  listCommunityReports,
  pinCommunityPost,
  readCommunityPost,
  removeCommunityPost,
  reportCommunityPost,
  updateCommunitySettings,
} from '../index.js';
import {
  actionsOf,
  bellOf,
  company,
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

const TITLE = 'Secret title';
const TEXT = 'Secret text';
let place: Awaited<ReturnType<typeof company>>;
beforeEach(async () => {
  place = await company(db);
});

/** Every word about Community that the database has of a company. */
async function wordsOf(organisationId: string): Promise<string> {
  const found = [];
  for (const table of ['community_posts', 'community_reports', 'notifications', 'audit_events']) {
    const { rows } = await db.execute(sql`select row_to_json(t) as "row"
      from ${sql.identifier(table)} t where organisation_id = ${organisationId}`);
    found.push(...rows);
  }
  return JSON.stringify(found);
}

/** A post by Ana that Ben reported and Ana deleted. */
async function deletedPost(courseId?: string, { ana, ben } = place): Promise<string> {
  const id = await posted(db, ana, TITLE, TEXT, courseId);
  expect(await reportCommunityPost(db, ben, id)).toBe('reported');
  expect(await deleteCommunityPost(db, ana, id)).toBe(true);
  return id;
}

describe('a reported post that its writer deletes', () => {
  it('is still there for those who look at reports', async () => {
    const id = await deletedPost();
    expect(await listCommunityReports(db, place.admin)).toEqual([
      {
        ...{ id, postId: id, title: TITLE, text: TEXT, isReply: false, people: 1 },
        ...{ author: { name: 'Ana Ruiz' }, edited: false, deleted: 'by_writer' },
        at: expect.any(String),
      },
    ]);
  });

  it('is gone for everybody else, in every read and every change', async () => {
    const { ana, ben, admin, person } = place;
    const id = await deletedPost();
    for (const me of [ana, ben, admin]) {
      expect(await listCommunityPosts(db, me, PAGE)).toEqual([]);
      expect(await listCommunityPosts(db, me, { ...PAGE, search: 'secret' })).toEqual([]);
      expect(await readCommunityPost(db, me, { id, ...PAGE })).toBeUndefined();
    }
    expect(await reportCommunityPost(db, ben, id)).toBe('not_found');
    expect(await reportCommunityPost(db, await person(), id)).toBe('not_found');
    expect(await deleteCommunityPost(db, ana, id)).toBe(false);
    expect(await editCommunityPost(db, ana, { id, text: TEXT, version: 1 })).toBe('not_found');
    const reply = { id: crypto.randomUUID(), postId: id, text: 'Late' };
    expect(await createCommunityReply(db, ben, reply)).toBe('not_found');
    expect(await pinCommunityPost(db, admin, RUNS, { id, pinned: true })).toBe('not_found');
    expect(await closeCommunityPost(db, admin, RUNS, { id, closed: true })).toBe('not_found');
  });

  it('tells its writer nothing: sending it again answers as for any deleted post', async () => {
    const { ana } = place;
    const plain = await posted(db, ana, TITLE, TEXT);
    await deleteCommunityPost(db, ana, plain);
    for (const id of [plain, await deletedPost()]) {
      const again = await createCommunityPost(db, ana, { id, title: TITLE, text: TEXT });
      expect(again).toBe('used_id');
    }
  });

  it('is in no file of personal data, of the writer or of whoever reported it', async () => {
    const { organisationId, ana, ben } = place;
    await deletedPost();
    for (const { id: userId } of [ana, ben]) {
      const rows: unknown[] = [];
      await readPersonData(db, { organisationId, userId, isOneself: true }, (_, found) => {
        rows.push(...found);
      });
      expect(rows.length).toBeGreaterThan(0);
      expect(JSON.stringify(rows)).not.toContain('Secret');
    }
  });

  it.each([
    ['Keep', closeCommunityReports],
    ['Remove', removeCommunityPost],
  ])('is gone for good after %s, also from the audit log', async (_, end) => {
    const { organisationId, admin } = place;
    const id = await deletedPost();
    expect(await wordsOf(organisationId)).toContain('Secret');
    expect(await end(db, admin, RUNS, id)).toBe('done');
    expect(await end(db, admin, RUNS, id)).toBe('not_found');
    expect(await listCommunityReports(db, admin)).toEqual([]);
    expect(await wordsOf(organisationId)).not.toContain('Secret');
    expect(await actionsOf(db, organisationId)).toEqual(['community.post_removed']);
  });

  it('says when it was changed after the report, with the last words', async () => {
    const { ana, ben, admin } = place;
    const id = await posted(db, ana, TITLE, TEXT);
    await reportCommunityPost(db, ben, id);
    await editCommunityPost(db, ana, { id, text: 'Fine', version: 1 });
    await deleteCommunityPost(db, ana, id);
    const expected = { title: TITLE, text: 'Fine', edited: true, deleted: 'by_writer' };
    expect(await listCommunityReports(db, admin)).toMatchObject([expected]);
  });
});

describe('a reported reply', () => {
  it('that its writer deletes is out of the post, its count and its notice', async () => {
    const { ana, ben, admin } = place;
    const postId = await posted(db, ana, 'Flour?');
    const id = await replied(db, ben, postId, TEXT);
    await reportCommunityPost(db, ana, id);
    await deleteCommunityPost(db, ben, id);
    expect(await listCommunityPosts(db, ana, PAGE)).toMatchObject([{ replies: 0 }]);
    expect(await listCommunityPosts(db, ana, { ...PAGE, search: 'secret' })).toEqual([]);
    expect((await readCommunityPost(db, ana, { id: postId, ...PAGE }))?.items).toEqual([]);
    expect(JSON.stringify(await bellOf(db, ana))).not.toContain('Secret');
    const expected = { id, postId, title: 'Flour?', text: TEXT, deleted: 'by_writer' };
    expect(await listCommunityReports(db, admin)).toMatchObject([expected]);
  });

  it('stays for its report when the post is deleted, and nothing of the post does', async () => {
    const { organisationId, ana, ben, admin } = place;
    const postId = await posted(db, ana, 'Plain title', 'Plain text');
    const [id] = [await replied(db, ben, postId, TEXT), await replied(db, ben, postId, 'Plain')];
    await reportCommunityPost(db, ana, id);
    await deleteCommunityPost(db, ana, postId);
    const expected = { id, postId, title: null, text: TEXT, isReply: true, deleted: 'with_post' };
    expect(await listCommunityReports(db, admin)).toMatchObject([expected]);
    expect(await wordsOf(organisationId)).not.toContain('Plain');
    expect(await bellOf(db, ana)).toEqual([]);
  });

  it('and its reported post are two reports, each with an end of its own', async () => {
    const { ana, ben, admin } = place;
    const postId = await posted(db, ana, TITLE, TEXT);
    const id = await replied(db, ben, postId, 'Bad reply');
    await reportCommunityPost(db, ben, postId);
    await reportCommunityPost(db, ana, id);
    await deleteCommunityPost(db, ben, id);
    await deleteCommunityPost(db, ana, postId);
    const waiting = async () =>
      (await listCommunityReports(db, admin)).map(({ text, deleted }) => [text, deleted]);
    expect(await waiting()).toEqual([
      [TEXT, 'by_writer'],
      ['Bad reply', 'by_writer'],
    ]);
    expect(await removeCommunityPost(db, admin, RUNS, postId)).toBe('done');
    expect(await waiting()).toEqual([['Bad reply', 'by_writer']]);
  });

  it('that was deleted goes for good when an admin removes the post', async () => {
    const { organisationId, ana, ben, admin } = place;
    const postId = await posted(db, ana);
    const id = await replied(db, ben, postId, TEXT);
    await reportCommunityPost(db, ana, id);
    await deleteCommunityPost(db, ben, id);
    expect(await removeCommunityPost(db, admin, RUNS, postId)).toBe('done');
    expect(await listCommunityReports(db, admin)).toEqual([]);
    expect(await wordsOf(organisationId)).not.toContain('Secret');
  });
});

describe('nothing is left over', () => {
  it('when its writer is deleted', async () => {
    const { organisationId, ana, admin } = place;
    await deletedPost();
    await db.delete(users).where(eq(users.id, ana.id));
    expect(await listCommunityReports(db, admin)).toEqual([]);
    expect(await wordsOf(organisationId)).not.toContain('Secret');
  });

  it('when everybody who reported it is deleted, and not before', async () => {
    const { organisationId, ana, ben, admin, person } = place;
    const cleo = await person('Cleo Park');
    const id = await posted(db, ana, TITLE, TEXT);
    await reportCommunityPost(db, ben, id);
    await reportCommunityPost(db, cleo, id);
    await deleteCommunityPost(db, ana, id);
    await db.delete(users).where(eq(users.id, ben.id));
    expect(await listCommunityReports(db, admin)).toMatchObject([{ text: TEXT, people: 1 }]);
    await db.delete(users).where(eq(users.id, cleo.id));
    expect(await wordsOf(organisationId)).not.toContain('Secret');
  });

  it('when its course is deleted for good', async () => {
    const inCourse = await withCourse(db);
    await deletedPost(inCourse.courseId, inCourse);
    await db.delete(enrolments).where(eq(enrolments.courseId, inCourse.courseId));
    await db.delete(courses).where(eq(courses.id, inCourse.courseId));
    expect(await wordsOf(inCourse.organisationId)).not.toContain('Secret');
  });

  it('and no report has half a text, or a writer without one', async () => {
    const { organisationId, ana, ben } = place;
    const id = await posted(db, ana);
    await reportCommunityPost(db, ben, id);
    for (const half of [{ keptBody: 'x' }, { keptTitle: 'x' }, { keptAuthorId: ana.id }]) {
      const change = db
        .update(communityReports)
        .set(half)
        .where(eq(communityReports.organisationId, organisationId));
      expect(await constraintOf(change)).toBe('community_reports_kept');
    }
  });
});

describe('who sees it', () => {
  it('nobody in another company, or in another space', async () => {
    const all = await withCourse(db);
    const id = await deletedPost(all.courseId, all);
    const other = await company(db);
    const inCourse = (me: CommunityMe) => listCommunityReports(db, me, all.courseId);
    expect(await inCourse(other.admin)).toEqual([]);
    expect(await listCommunityReports(db, all.admin)).toEqual([]);
    expect(await inCourse(all.tia)).toMatchObject([{ id, text: TEXT }]);
    expect(await closeCommunityReports(db, other.admin, RUNS, id)).toBe('not_found');
    const onlyCompany = { company: RULES };
    expect(await closeCommunityReports(db, all.admin, onlyCompany, id)).not.toBe('done');
    expect(await removeCommunityPost(db, all.author, { courses: RUNS.courses }, id)).toBe('done');
    expect(await actionsOf(db, all.organisationId)).toEqual(['community.course_post_removed']);
  });

  it('not the admin who wrote it, who can’t end the report in any way', async () => {
    const { organisationId, ana, admin } = place;
    const other = await seedActor(db, organisationId, 'it_admin');
    const ids = [await posted(db, admin, TITLE, TEXT), await posted(db, admin, TITLE, TEXT)];
    for (const id of ids) {
      await reportCommunityPost(db, ana, id);
    }
    expect(await deleteCommunityPost(db, admin, ids[0])).toBe(true);
    expect(await removeCommunityPost(db, admin, RUNS, ids[1])).toBe('done');
    expect(await listCommunityReports(db, admin)).toEqual([]);
    for (const id of ids) {
      expect(await closeCommunityReports(db, admin, RUNS, id)).toBe('not_found');
      expect(await removeCommunityPost(db, admin, RUNS, id)).toBe('not_found');
    }
    expect(await listCommunityReports(db, other)).toMatchObject(ids.map((id) => ({ id })));
  });

  it('nobody while Community is off, and the admins again after that', async () => {
    const { admin } = place;
    const id = await deletedPost();
    const set = (enabled: boolean, version: number) =>
      updateCommunitySettings(db, admin, RULES, { enabled, version });
    await set(false, 1);
    expect(await listCommunityReports(db, admin)).toEqual([]);
    expect(await closeCommunityReports(db, admin, RUNS, id)).toBe('not_found');
    await set(true, 2);
    expect(await listCommunityReports(db, admin)).toMatchObject([{ id, text: TEXT }]);
  });
});
