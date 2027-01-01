import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { finishedAt, seedInModules, type InModules } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { removalOf, seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import {
  copyCourse,
  findCourseModules,
  findMyOutline,
  launchItem,
  restoreItem,
  saveCourseModules,
  setPublished,
} from '../../index.js';

const { attempts, auditEvents, courseCertificates, courseCertificateSettings, courses } = schema;

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const HIDDEN = { hidden: true };
const SHOWN = { hidden: false };
type Mark = { hidden?: boolean; optional?: boolean };

/** Two modules: two lessons that are done once opened, then one more. */
async function course(): Promise<InModules & { second: string }> {
  const opened = { completionRule: 'on_open' } as const;
  const who = await seedInModules(t.db, await seedOrganisation(t.db), [opened, opened]);
  const { organisationId, courseId } = who;
  const later = await seedModule(t.db, { organisationId, courseId }, 1);
  who.items.push(await seedItem(t.db, later, 0, opened));
  return { ...who, second: later.id };
}
type Course = Awaited<ReturnType<typeof course>>;

const launch = async (who: InModules, index: number) =>
  (await launchItem(t.db, { ...who, itemId: who.items[index] })).status;

/** Saves the course as its author sends it: with these marks, or without any. */
function save(who: Course, revision: number, marks: Mark[] = [], modules: Mark[] = []) {
  const items = who.items.map((id, at) => ({
    ...{ id, title: `Part ${at}`, description: null },
    ...marks[at],
  }));
  return saveCourseModules(t.db, unnamed(who.organisationId), {
    courseId: who.courseId,
    revision,
    wasPublished: true,
    modules: [
      { id: who.module.id, title: 'First', items: items.slice(0, 2), ...modules[0] },
      { id: who.second, title: 'Second', items: items.slice(2), ...modules[1] },
    ],
  });
}

async function seen(who: InModules) {
  const result = await findMyOutline(t.db, who);
  if (result.status !== 'found') {
    throw Error(result.status);
  }
  const { itemCounts, modules, course } = result.outline;
  const titles = modules.map(({ title, items }) => [title, ...items.map((item) => item.title)]);
  return { itemCounts, titles, completedAt: course.completedAt, inList: course.itemCounts };
}

const publish = (who: InModules, published: boolean) =>
  setPublished(t.db, unnamed(who.organisationId), who.courseId, published);

describe('what learners get of a course with something hidden', () => {
  it('is everything but the hidden lesson, which does not open', async () => {
    const who = await course();
    expect(await save(who, 0, [{}, HIDDEN])).toMatchObject({ status: 'saved' });
    const itemCounts = { total: 2, completed: 0 };
    expect(await seen(who)).toMatchObject({
      titles: [
        ['First', 'Part 0'],
        ['Second', 'Part 2'],
      ],
      itemCounts,
      inList: itemCounts,
    });
    expect(await launch(who, 1)).toBe('item_not_found');
    expect(await launch(who, 0)).toBe('launched');
  });

  it('is nothing of a hidden module, not its name either', async () => {
    const who = await course();
    await save(who, 0, [], [HIDDEN]);
    expect(await seen(who)).toMatchObject({
      titles: [['Second', 'Part 2']],
      itemCounts: { total: 1, completed: 0 },
    });
    expect([await launch(who, 0), await launch(who, 1)]).toEqual([
      'item_not_found',
      'item_not_found',
    ]);
    await launch(who, 2);
    expect((await seen(who)).completedAt).toBeInstanceOf(Date);
  });
});

describe('hiding what somebody still had to do', () => {
  it.each<[string, Mark[], Mark[]]>([
    ['the last lesson', [{}, {}, HIDDEN], []],
    ['its module', [], [{}, HIDDEN]],
  ])('completes the course with %s, with its certificate', async (_, marks, modules) => {
    const who = await course();
    const { organisationId, courseId } = who;
    await t.db
      .insert(courseCertificateSettings)
      .values({ courseId, organisationId, enabled: true });
    await launch(who, 0);
    await launch(who, 1);
    expect(await finishedAt(t.db, who.id)).toBeNull();

    expect(await save(who, 0, marks, modules)).toMatchObject({ status: 'saved', finished: 1 });

    const completedAt = await finishedAt(t.db, who.id);
    expect(completedAt).toBeInstanceOf(Date);
    const ofPerson = eq(courseCertificates.enrolmentId, who.id);
    expect(await t.db.select().from(courseCertificates).where(ofPerson)).toMatchObject([
      { completedAt },
    ]);
  });

  it('completes nothing for somebody who has only done what is hidden now', async () => {
    const who = await course();
    await launch(who, 0);
    await save(who, 0, [HIDDEN]);
    expect(await seen(who)).toMatchObject({
      itemCounts: { total: 2, completed: 0 },
      completedAt: null,
    });
  });
});

it('gives everything back once it is shown, and keeps the day the course was completed', async () => {
  const who = await course();
  await launch(who, 0);
  await launch(who, 1);
  const work = () => t.db.select().from(attempts).where(eq(attempts.itemId, who.items[1]));
  const before = await work();
  expect(before).toHaveLength(1);
  await save(who, 0, [{}, HIDDEN, HIDDEN]);
  const completedAt = await finishedAt(t.db, who.id);
  expect(await work()).toEqual(before);

  await save(who, 1, [{}, SHOWN, SHOWN]);

  expect(await work()).toEqual(before);
  expect(await seen(who)).toMatchObject({
    itemCounts: { total: 3, completed: 2 },
    completedAt,
  });
  expect(completedAt).toBeInstanceOf(Date);
});

describe('an author', () => {
  const stored = async ({ organisationId, courseId }: InModules) =>
    (await findCourseModules(t.db, organisationId, courseId))?.modules.map(({ hidden, items }) => [
      hidden,
      ...items.map((item) => item.hidden),
    ]);

  it('keeps seeing it, and it stays hidden in a save that does not speak of it', async () => {
    const who = await course();
    await save(who, 0, [{}, HIDDEN], [{}, HIDDEN]);
    const marks = [
      [false, false, true],
      [true, false],
    ];
    expect(await stored(who)).toEqual(marks);
    await save(who, 1);
    expect(await stored(who)).toEqual(marks);
  });

  it('is told when somebody else saved in between, and nothing is hidden', async () => {
    const who = await course();
    await save(who, 0, [{}, HIDDEN]);
    expect(await save(who, 0, [HIDDEN, {}])).toEqual({ status: 'modules_changed' });
    expect(await stored(who)).toEqual([
      [false, false, true],
      [false, false],
    ]);
  });

  it('of another company finds no such course', async () => {
    const who = await course();
    const organisationId = await seedOrganisation(t.db);
    expect(await save({ ...who, organisationId }, 0, [HIDDEN])).toEqual({ status: 'not_found' });
    expect(await stored(who)).toEqual([
      [false, false, false],
      [false, false],
    ]);
  });

  it('is on record as changing the lessons', async () => {
    const who = await course();
    await save(who, 0, [HIDDEN], [{}, HIDDEN]);
    const mine = and(
      eq(auditEvents.targetId, who.courseId),
      eq(auditEvents.action, 'course.modules_changed'),
    );
    expect(await t.db.select().from(auditEvents).where(mine)).toMatchObject([
      { details: { itemsChanged: expect.anything(), modulesChanged: expect.anything() } },
    ]);
  });

  it('gets the same marks in a copy of the course', async () => {
    const who = await course();
    await save(who, 0, [{}, HIDDEN], [{}, HIDDEN]);
    const copy = await copyCourse(t.db, unnamed(who.organisationId), who.courseId);
    if (!copy || copy === 'copy_deleted') {
      throw Error('Missing copy');
    }
    expect(await stored({ ...who, courseId: copy.course.id })).toEqual([
      [false, false, true],
      [true, false],
    ]);
  });
});

describe('a course needs a lesson that learners see', () => {
  const ALL = [HIDDEN, HIDDEN];

  it('while it is published', async () => {
    const who = await course();
    expect(await save(who, 0, [], ALL)).toEqual({ status: 'shown_lesson' });
    expect(await save(who, 0, [HIDDEN, HIDDEN, HIDDEN])).toEqual({ status: 'shown_lesson' });
    expect((await seen(who)).itemCounts.total).toBe(3);
  });

  it('before it is published, and not while it is a draft', async () => {
    const who = await course();
    await publish(who, false);
    expect(await save(who, 0, [], ALL)).toMatchObject({ status: 'saved' });
    expect(await publish(who, true)).toEqual({ status: 'shown_lesson' });
    await save(who, 1, [], [SHOWN, HIDDEN]);
    expect(await publish(who, true)).toMatchObject({ status: 'updated' });
  });

  it('that is required, as a hidden one does not count', async () => {
    const who = await course();
    const optional = { optional: true };
    expect(await save(who, 0, [optional, optional, HIDDEN])).toEqual({
      status: 'required_lesson',
    });
  });

  it('that is required, also when one that was taken out comes back', async () => {
    const who = await course();
    await publish(who, false);
    const extra = await seedItem(t.db, who.module, 9, { optional: true });
    // Left out of what is sent, so it is taken out.
    await save(who, 0, [], ALL);
    const place = { courseId: who.courseId, itemId: extra, removal: await removalOf(t.db, extra) };
    const back = () => restoreItem(t.db, unnamed(who.organisationId), place);
    expect(await back()).toEqual({ status: 'required_lesson' });
    await t.db.update(courses).set({ inOrder: false }).where(eq(courses.id, who.courseId));
    await save(who, 1, [], [SHOWN, HIDDEN]);
    expect(await back()).toMatchObject({ status: 'restored' });
  });
});
