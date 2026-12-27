import { asc, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { policy, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { CompanyClosedError } from '../../company-access.js';
import { type PeopleActor } from '../../people/types.js';
import * as schema from '../../schema.js';
import { deleteCourse } from '../delete.js';
import { titlesHere, importDrafts } from '../import-drafts.js';
import { sameId } from '../../same-id.js';
import { draft, importOf } from './drafts-to-make.js';

const { auditEvents, courseItems, courseModules, courses, enrolments, libraryItems } = schema;
const RULES = policy('courses');
let t: OpenTestDb;
let actor: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  actor = await seedActor(t.db, await seedOrganisation(t.db), 'author');
});
afterAll(() => t.close());

const run = (asked: ReturnType<typeof importOf>, as = actor) =>
  importDrafts(t.db, as, RULES, asked);
const coursesOf = ({ organisationId } = actor) =>
  t.db
    .select()
    .from(courses)
    .where(eq(courses.organisationId, organisationId))
    .orderBy(asc(courses.title));
const mine = (table: typeof libraryItems | typeof enrolments | typeof auditEvents) =>
  t.db.select().from(table).where(eq(table.organisationId, actor.organisationId));

describe('making the courses of a file', () => {
  it('makes drafts with their modules and lessons in order, and nothing else', async () => {
    expect(await run(importOf([draft('Fire', 'Safety'), draft('Water')]))).toEqual({
      status: 'made',
      ids: [expect.any(String), expect.any(String)],
    });
    const made = await coursesOf();
    expect(made).toMatchObject([
      { title: 'Fire', category: 'Safety', published: false, hasModules: true, kind: null },
      { title: 'Water', category: null, published: false, hasModules: true, kind: null },
    ]);
    const lessons = await t.db
      .select({
        module: courseModules.title,
        lesson: courseItems.title,
        activity: courseItems.activity,
        library: courseItems.libraryItemId,
      })
      .from(courseItems)
      .innerJoin(courseModules, eq(courseModules.id, courseItems.moduleId))
      .where(eq(courseItems.courseId, made[0].id))
      .orderBy(asc(courseModules.position), asc(courseItems.position));
    expect(lessons).toEqual([
      { module: 'Start', lesson: 'One', activity: null, library: null },
      { module: 'Start', lesson: 'Two', activity: 'coach', library: null },
      { module: 'End', lesson: 'Three', activity: null, library: null },
    ]);
    expect(await mine(libraryItems)).toEqual([]);
    expect(await mine(enrolments)).toEqual([]);
  });

  it('records each course as when it is made by hand', async () => {
    await run(importOf([draft('Fire'), draft('Water')]));
    const made = await coursesOf();
    const records = await mine(auditEvents);
    expect(records).toHaveLength(2);
    for (const { id } of made) {
      expect(records).toContainEqual(
        expect.objectContaining({
          action: 'course.created',
          targetId: id,
          actorId: actor.id,
          requestId: actor.requestId,
          details: {},
        }),
      );
    }
  });

  it('leaves a course of the same title as it is, and makes another', async () => {
    await run(importOf([draft('Fire', 'Old')]));
    const before = await coursesOf();
    expect(
      await run(importOf([draft('fire', 'New')], { here: [{ title: 'fire', courses: 1 }] })),
    ).toMatchObject({
      status: 'made',
    });
    const after = await coursesOf();
    expect(after).toHaveLength(2);
    expect(after).toContainEqual(before[0]);
  });
});

describe('titles that are here', () => {
  it('are found whatever the number and kind of spaces, and however an accent is stored', async () => {
    await t.db.insert(courses).values(
      ['Fire safety', 'Two  spaces', 'Cafe\u0301 basics'].map((title) => ({
        organisationId: actor.organisationId,
        title,
      })),
    );
    const asked = ['Fire  safety', 'New', 'two\u00a0spaces', 'Caf\u00e9 basics', 'Firesafety'];
    expect(await titlesHere(t.db, actor.organisationId, asked)).toEqual([
      { title: 'Fire  safety', courses: 1 },
      { title: 'two\u00a0spaces', courses: 1 },
      { title: 'Caf\u00e9 basics', courses: 1 },
    ]);
  });

  it('are found whatever their letter case, in this company only', async () => {
    const other = await seedActor(t.db, await seedOrganisation(t.db), 'author');
    await run(importOf([draft('Fire'), draft('Ärger, "groß"')]));
    await run(importOf([draft('Water')]), other);
    const asked = ['FIRE', 'Water', 'ärger, "groß"', '=1+1'];
    expect(await titlesHere(t.db, actor.organisationId, asked)).toEqual([
      { title: 'FIRE', courses: 1 },
      { title: 'ärger, "groß"', courses: 1 },
    ]);
  });

  it('come with how many courses have each, however each of them is written', async () => {
    await t.db.insert(courses).values(
      ['Fire safety', 'FIRE  safety', 'fire\u00a0safety', 'Water'].map((title) => ({
        organisationId: actor.organisationId,
        title,
      })),
    );
    expect(await titlesHere(t.db, actor.organisationId, ['Water', 'Fire safety'])).toEqual([
      { title: 'Water', courses: 1 },
      { title: 'Fire safety', courses: 3 },
    ]);
  });
});

describe('a course that is deleted, and can come back', () => {
  const remove = (id: string) => deleteCourse(t.db, actor, id);

  it('does not take its title from a file', async () => {
    await run(importOf([draft('Fire'), draft('Water')]));
    const [fire] = await coursesOf();
    await remove(fire.id);
    const { organisationId } = actor;
    const asked = ['Fire', 'Water'];
    expect(await titlesHere(t.db, organisationId, asked)).toEqual([{ title: 'Water', courses: 1 }]);
    expect(await run(importOf([draft('Fire')]))).toMatchObject({ status: 'made' });
    expect(await titlesHere(t.db, organisationId, asked)).toEqual([
      { title: 'Fire', courses: 1 },
      { title: 'Water', courses: 1 },
    ]);
  });

  it('is found by the import that made it, which makes nothing again', async () => {
    const asked = importOf([draft('Fire'), draft('Water')]);
    const first = await run(asked);
    for (const id of first.status === 'made' ? first.ids : []) {
      await remove(id);
    }
    expect(await run(asked)).toEqual({ status: 'already_made', courses: 2 });
    expect(await coursesOf()).toHaveLength(2);
  });
});

describe('what changed since the check', () => {
  it('makes nothing when a title is here now that was not', async () => {
    await run(importOf([draft('Water')]));
    expect(await run(importOf([draft('Fire'), draft('Water')]))).toEqual({
      status: 'changed_since',
    });
    expect(await coursesOf()).toHaveLength(1);
  });

  it('makes nothing when one more course has a title that was here already', async () => {
    await run(importOf([draft('Fire')]));
    const here = [{ title: 'Fire', courses: 1 }];
    expect(await run(importOf([draft('Fire')], { here }))).toMatchObject({ status: 'made' });
    expect(await run(importOf([draft('Fire')], { here }))).toEqual({ status: 'changed_since' });
    expect(await coursesOf()).toHaveLength(2);
  });

  it('makes nothing for someone who may no longer make courses', async () => {
    await t.db.delete(schema.roleAssignments).where(eq(schema.roleAssignments.userId, actor.id));
    expect(await run(importOf([draft('Fire')]))).toEqual({ status: 'not_allowed' });
    expect(await coursesOf()).toEqual([]);
  });

  it('makes nothing in a company that is closed', async () => {
    await t.db
      .update(schema.organisations)
      .set({ closedAt: new Date() })
      .where(eq(schema.organisations.id, actor.organisationId));
    await expect(run(importOf([draft('Fire')]))).rejects.toThrow(CompanyClosedError);
    expect(await coursesOf()).toEqual([]);
  });

  it('makes no course at all when one of them cannot be written', async () => {
    const wrong = { ...draft('Water'), title: 'x'.repeat(201) };
    await expect(run(importOf([draft('Fire'), wrong]))).rejects.toThrow();
    expect(await coursesOf()).toEqual([]);
    expect(await mine(auditEvents)).toEqual([]);
  });
});

describe('the same import, sent again', () => {
  const twice = importOf([draft('Fire'), draft('Water'), draft('Wind')]);

  it('writes nothing, whatever happened to its courses, while one is there', async () => {
    const first = await run(twice);
    const [fire, water, wind] = first.status === 'made' ? first.ids : [];
    await t.db.update(courses).set({ title: 'Renamed' }).where(eq(courses.id, water));
    await t.db.update(courses).set({ published: true }).where(eq(courses.id, wind));
    await t.db.delete(courses).where(eq(courses.id, fire));
    const before = await coursesOf();

    expect(await run(twice)).toEqual({ status: 'already_made', courses: 2 });
    expect(await coursesOf()).toEqual(before);
    expect(await mine(auditEvents)).toHaveLength(3);
  });

  it('is the same one when its key comes in capitals, with the ids small letters gave', async () => {
    const key = crypto.randomUUID();
    const asked = importOf([draft('Fire')], { key });
    const ids = [sameId('course-import', actor.organisationId, key, 'Fire')];
    expect(await run(asked)).toEqual({ status: 'made', ids });

    expect(await run({ ...asked, key: key.toUpperCase() })).toEqual({
      status: 'already_made',
      courses: 1,
    });
    expect(await coursesOf()).toHaveLength(1);
  });

  it('makes them again once all of them are gone', async () => {
    const first = await run(twice);
    const ids = first.status === 'made' ? first.ids : [];
    await t.db.delete(courses).where(inArray(courses.id, ids));
    expect(await run(twice)).toEqual({ status: 'made', ids });
  });

  it("makes another company's own courses there, and says nothing of the first", async () => {
    const other = await seedActor(t.db, await seedOrganisation(t.db), 'author');
    const first = await run(twice);
    const second = await run(twice, other);
    expect(second.status).toBe('made');
    const ids = [first, second].flatMap((made) => (made.status === 'made' ? made.ids : []));
    expect(new Set(ids).size).toBe(6);
    expect(await coursesOf(other)).toHaveLength(3);
    expect(await coursesOf()).toHaveLength(3);
  });
});
