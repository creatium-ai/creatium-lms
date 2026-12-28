import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newCmi5Package } from '../../../__tests__/cmi5-seeds.js';
import { LINK_CONTENT, seedCourse } from '../../../__tests__/course-seeds.js';
import { SCORM_ITEM, seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { newPackage } from '../../../__tests__/scorm-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { addCmi5Package } from '../../cmi5/index.js';
import { addScormPackage } from '../../scorm/index.js';
import { findCourseModules } from '../index.js';

// Two people have the page of one lesson open, and each uploads a package in its place.

const { auditEvents, cmi5Packages, courseItems, scormPackages } = schema;

let t: OpenTestDb;
let org: string;
let ann: string;
let ben: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  ann = await seedPerson(t.db, org);
  ben = await seedPerson(t.db, org);
});
afterAll(() => t.close());

interface Place {
  courseId: string;
  itemId: string | null;
}
interface Sent {
  by?: string | null;
  seen?: string | null;
}

const targetOf = ({ itemId }: Place) => (itemId === null ? {} : { target: { itemId } });
const actor = (id: string | null) => ({ id, organisationId: org, requestId: null });

async function send(place: Place, { by = ann, seen }: Sent = {}) {
  const changes = { ...targetOf(place), packageSeen: seen };
  const result = await addScormPackage(t.db, actor(by), newPackage(place.courseId, changes));
  return result.status === 'added' ? result.package.id : result.status;
}
async function sendCmi5(place: Place, { by = ann, seen }: Sent = {}) {
  const changes = { ...targetOf(place), packageSeen: seen };
  const result = await addCmi5Package(t.db, actor(by), newCmi5Package(place.courseId, changes));
  return result.status === 'added' ? result.package.id : result.status;
}

async function aLesson(values = {}): Promise<Place> {
  const courseId = await seedCourse(t.db, org, {
    published: false,
    kind: null,
    contentUrl: null,
    completionRule: null,
  });
  const module = await seedModule(t.db, { organisationId: org, courseId });
  return { courseId, itemId: await seedItem(t.db, module, 0, values) };
}
const aWholeCourse = async (): Promise<Place> => ({
  courseId: await seedCourse(t.db, org, { published: false, ...LINK_CONTENT }),
  itemId: null,
});

const PLACES = [
  ['a lesson', () => aLesson()],
  ['a whole course', aWholeCourse],
] as const;

/** Everything an upload may write. */
async function written({ courseId }: Place) {
  const { db } = t;
  return {
    course: await findCourseModules(db, org, courseId),
    items: await db.select().from(courseItems).where(eq(courseItems.courseId, courseId)),
    scorm: await db.select().from(scormPackages).where(eq(scormPackages.courseId, courseId)),
    cmi5: await db.select().from(cmi5Packages).where(eq(cmi5Packages.courseId, courseId)),
    events: await db.select().from(auditEvents).where(eq(auditEvents.targetId, courseId)),
  };
}

describe.each(PLACES)('the package of %s that somebody else replaced', (_what, make) => {
  it('is not replaced again from a page that shows the one before, and nothing is written', async () => {
    const place = await make();
    const first = await send(place);
    const second = await send(place, { by: ben, seen: first });
    const before = await written(place);

    expect(await send(place, { seen: first })).toBe('package_changed');
    expect(await sendCmi5(place, { seen: first })).toBe('package_changed');
    expect(await written(place)).toEqual(before);
    expect(before.scorm.map(({ id }) => id)).toEqual([first, second]);
  });

  it('is replaced on purpose by who has seen the new one', async () => {
    const place = await make();
    const second = await send(place, { by: ben, seen: await send(place) });
    expect(await send(place, { seen: second })).toMatch(/-/);
  });

  it('is replaced as ever by a page that does not say what it shows', async () => {
    const place = await make();
    await send(place, { by: ben, seen: await send(place) });
    expect(await send(place)).toMatch(/-/);
  });

  it('counts for a package of the other kind, too', async () => {
    const place = await make();
    const first = await send(place);
    const second = await sendCmi5(place, { by: ben, seen: first });
    expect(await send(place, { seen: first })).toBe('package_changed');
    expect(await send(place, { seen: second })).toMatch(/-/);
  });

  it('counts for a page that showed no package yet', async () => {
    const place = await make();
    expect(await send(place, { by: ben, seen: null })).toMatch(/-/);
    expect(await send(place, { seen: null })).toBe('package_changed');
  });

  it('is told apart from one of their own, sent again as the answer got lost', async () => {
    const place = await make();
    const first = await send(place);
    const lost = await send(place, { by: ben, seen: first });
    const again = await send(place, { by: ben, seen: first });
    expect([lost, again]).not.toContain('package_changed');

    await send(place, { by: ann, seen: again });
    expect(await send(place, { by: ben, seen: first })).toBe('package_changed');
  });

  it('is nobody’s own when it is not known who sent it', async () => {
    const place = await make();
    const first = await send(place, { by: null });
    await send(place, { by: null, seen: first });
    expect(await send(place, { by: null, seen: first })).toBe('package_changed');
  });
});

describe('a lesson', () => {
  it('that opens something else by now was changed, too', async () => {
    const place = await aLesson(SCORM_ITEM);
    const first = await send(place);
    const link = { kind: 'link', contentUrl: 'https://example.test/new' } as const;
    await t.db
      .update(courseItems)
      .set({ ...link, completionRule: 'on_confirm' })
      .where(eq(courseItems.id, place.itemId!));
    expect(await send(place, { seen: first })).toBe('package_changed');
  });

  it('that was removed is no longer there, whatever its package was', async () => {
    const place = await aLesson();
    const first = await send(place);
    await send(place, { by: ben, seen: first });
    await t.db
      .update(courseItems)
      .set({ removedAt: new Date(), moduleId: null })
      .where(eq(courseItems.id, place.itemId!));
    expect(await send(place, { seen: first })).toBe('no_place');
  });

  it('is not held up by a new package in the lesson beside it', async () => {
    const one = await aLesson();
    const [{ moduleId }] = await t.db
      .select({ moduleId: courseItems.moduleId })
      .from(courseItems)
      .where(eq(courseItems.id, one.itemId!));
    const module = { id: moduleId, organisationId: org, courseId: one.courseId };
    const other = { ...one, itemId: await seedItem(t.db, module, 1) };
    const first = await send(one);
    await send(other, { by: ben, seen: null });
    expect(await send(one, { seen: first })).toMatch(/-/);
  });
});
