import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LINK_CONTENT, seedCourse } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { findCourse, setPublished } from '../authoring.js';
import { deleteCourse } from '../delete.js';
import { detailsRevision } from '../details-revision.js';
import { saveDraftModules, updateDraft } from '../drafts.js';
import { findCourseModules } from '../modules/index.js';

const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null };

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const actor = (organisationId = org) => ({ id: null, organisationId, requestId: 'request-1' });

/** A course that isn't published, and what someone has just read of it. */
async function draft() {
  const id = await seedCourse(t.db, org, { ...EMPTY, title: 'Fire safety' });
  const module = await seedModule(t.db, { organisationId: org, courseId: id }, 0, 'Basics');
  const item = await seedItem(t.db, module, 0, { title: 'The plan' });
  const course = (await findCourse(t.db, org, id))!;
  const { revision } = (await findCourseModules(t.db, org, id))!;
  return { id, module: module.id, item, details: detailsRevision(course), revision };
}
const auditOf = async (courseId: string) =>
  (
    await t.db
      .select({ action: schema.auditEvents.action })
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.targetId, courseId))
  ).map(({ action }) => action);

describe('a change to the details of a draft', () => {
  it('is saved from the details that were read, with a record of it', async () => {
    const { id, details } = await draft();
    const result = await updateDraft(
      t.db,
      actor(),
      { id, detailsRevision: details },
      { title: 'Fire' },
    );
    expect(result).toMatchObject({
      status: 'updated',
      course: { title: 'Fire', published: false },
    });
    expect(await auditOf(id)).toEqual(['course.updated']);
  });

  it('is refused once the course is published, also when that was after the read', async () => {
    const { id, details } = await draft();
    expect(await setPublished(t.db, actor(), id, true)).toMatchObject({ status: 'updated' });
    const from = { id, detailsRevision: details };
    expect(await updateDraft(t.db, actor(), from, { title: 'Fire' })).toEqual({
      status: 'published',
    });
    expect(await findCourse(t.db, org, id)).toMatchObject({ title: 'Fire safety' });
  });

  it('is refused when someone changed them after the read, but not after a lesson changed', async () => {
    const { id, details } = await draft();
    const from = { id, detailsRevision: details };
    await t.db.update(schema.courses).set({ modulesRevision: 9 }).where(eq(schema.courses.id, id));
    expect(await updateDraft(t.db, actor(), from, { title: 'Second' })).toMatchObject({
      status: 'updated',
    });
    expect(await updateDraft(t.db, actor(), from, { title: 'Third' })).toEqual({
      status: 'changed',
    });
    expect(await findCourse(t.db, org, id)).toMatchObject({ title: 'Second' });
  });

  it('finds no course of another company', async () => {
    const { id, details } = await draft();
    const other = actor(await seedOrganisation(t.db));
    const from = { id, detailsRevision: details };
    expect(await updateDraft(t.db, other, from, { title: 'Mine' })).toEqual({
      status: 'not_found',
    });
  });
});

it('finds no course that was deleted, for a change to its details or its modules', async () => {
  const { id, details, revision } = await draft();
  await deleteCourse(t.db, actor(), id);
  const from = { id, detailsRevision: details };
  const gone = { status: 'not_found' };
  expect(await updateDraft(t.db, actor(), from, { title: 'Late' })).toEqual(gone);
  const saved = { courseId: id, revision, modules: [] };
  expect(await saveDraftModules(t.db, actor(), saved)).toEqual(gone);
  const [kept] = await t.db.select().from(schema.courses).where(eq(schema.courses.id, id));
  expect(kept).toMatchObject({ title: 'Fire safety', modulesRevision: revision });
});

describe('a change to the modules of a draft', () => {
  const changed = ({ id, module, item, revision }: Awaited<ReturnType<typeof draft>>) => ({
    courseId: id,
    revision,
    modules: [
      {
        id: module,
        title: 'Basics',
        items: [
          { id: item, title: 'The plan', description: null },
          { title: 'New', description: null, content: LINK_CONTENT },
        ],
      },
    ],
  });

  it('is saved as any author saves them', async () => {
    const read = await draft();
    const saved = await saveDraftModules(t.db, actor(), changed(read));
    expect(saved).toMatchObject({ status: 'saved', counts: { itemsAdded: 1, itemsRemoved: 0 } });
    const again = await saveDraftModules(t.db, actor(), changed(read));
    expect(again).toEqual({ status: 'modules_changed' });
  });

  it('is refused once the course is published, also when that was after the read', async () => {
    const read = await draft();
    expect(await setPublished(t.db, actor(), read.id, true)).toMatchObject({ status: 'updated' });
    const { revision } = (await findCourseModules(t.db, org, read.id))!;
    // Publishing moves no revision, so the revision alone would let the change through.
    expect(revision).toBe(read.revision);
    expect(await saveDraftModules(t.db, actor(), changed(read))).toEqual({ status: 'published' });
    const { modules } = (await findCourseModules(t.db, org, read.id))!;
    expect(modules[0].items).toHaveLength(1);
  });

  it('finds no course of another company', async () => {
    const other = actor(await seedOrganisation(t.db));
    expect(await saveDraftModules(t.db, other, changed(await draft()))).toEqual({
      status: 'not_found',
    });
  });
});
