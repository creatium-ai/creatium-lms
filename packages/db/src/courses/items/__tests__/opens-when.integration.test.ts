import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  finishedAt,
  hideItem,
  seedInModules,
  setHidden,
  setModuleHidden,
  setModuleOpening,
  setOpening,
  type InModules,
} from '../../../__tests__/course-item-seeds.js';
import { seedLtiTool } from '../../../__tests__/lti-seeds.js';
import {
  questionsItem,
  SCORM_ITEM,
  seedItem,
  seedModule,
  toolItem,
} from '../../../__tests__/module-seeds.js';
import { questionTry } from '../../../__tests__/question-seeds.js';
import { commitCounting, launchScorm, seedScormPackage } from '../../../__tests__/scorm-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { previewOutline } from '../../preview/index.js';
import { type ScormResult } from '../../scorm/index.js';
import { launchItem } from '../launch.js';
import { isOpen } from '../opening.js';
import { type OpeningCondition } from '../opens-when.js';
import { findMyOutline } from '../outline.js';

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const opened = { completionRule: 'on_open' } as const;
const all = (...conditions: OpeningCondition[]) => ({
  opensWhen: { match: 'all' as const, conditions },
});
const any = (...conditions: OpeningCondition[]) => ({
  opensWhen: { match: 'any' as const, conditions },
});

type Course = InModules & { second: string; last: string };

/** Lessons A and B in one module, and the one that waits alone in the next. */
async function course(): Promise<Course> {
  const who = await seedInModules(t.db, org, [
    { ...opened, title: 'A' },
    { ...opened, title: 'B' },
  ]);
  const second = await seedModule(t.db, { organisationId: org, courseId: who.courseId }, 1);
  const last = await seedItem(t.db, second, 0, { ...opened, title: 'Last' });
  return { ...who, second: second.id, last };
}

const launch = async (who: InModules, itemId: string) =>
  (await launchItem(t.db, { ...who, itemId })).status;

/** What the two ways of asking say: the one rule in a statement, and the outline of the learner. */
async function waitOf(who: InModules, itemId: string) {
  const result = await findMyOutline(t.db, who);
  if (result.status !== 'found') {
    throw Error(result.status);
  }
  const items = result.outline.modules.flatMap((module) => module.items);
  const before = items.find(({ id }) => id === itemId)?.opensAfter;
  const [{ open }] = await t.db
    .select({ open: sql<boolean>`${isOpen()}` })
    .from(sql`course_items i join enrolments e on e.course_id = i.course_id`)
    .where(sql`i.id = ${itemId}::uuid and e.id = ${who.id}::uuid`);
  expect(open).toBe(before === undefined);
  return before;
}

describe('a lesson that waits', () => {
  it('opens once the lesson it names is done, and says which until then', async () => {
    const who = await course();
    const [a] = who.items;
    await setOpening(t.db, who.last, all({ lesson: a }));
    expect(await waitOf(who, who.last)).toEqual({ id: a, title: 'A', alternatives: [a] });
    expect(await launch(who, who.last)).toBe('opens_after');
    await launch(who, a);
    expect(await waitOf(who, who.last)).toBeUndefined();
    expect(await launch(who, who.last)).toBe('launched');
  });

  it('opens once every required lesson of a module is done', async () => {
    const who = await course();
    const [a, b] = who.items;
    await setOpening(t.db, who.last, all({ module: who.module.id }));
    await launch(who, a);
    expect(await waitOf(who, who.last)).toEqual({
      ...{ id: b, title: 'Module 1', alternatives: [b] },
      condition: 'you finish the module "Module 1"',
    });
    const { courseItems } = schema;
    await t.db.update(courseItems).set({ optional: true }).where(eq(courseItems.id, b));
    expect(await waitOf(who, who.last)).toBeUndefined();
  });

  it('needs all of them, or one of them', async () => {
    const who = await course();
    const [a, b] = who.items;
    await setOpening(t.db, who.last, any({ lesson: a }, { lesson: b }));
    expect(await waitOf(who, who.last)).toMatchObject({
      condition: 'you finish "A" or you finish "B"',
      alternatives: [a, b],
    });
    await launch(who, b);
    expect(await waitOf(who, who.last)).toBeUndefined();
    await setOpening(t.db, who.last, all({ lesson: a }, { lesson: b }));
    expect(await waitOf(who, who.last)).toMatchObject({ id: a, title: 'A' });
    await launch(who, a);
    expect(await waitOf(who, who.last)).toBeUndefined();
  });

  it('waits for what its module asks for as well', async () => {
    const who = await course();
    const [a, b] = who.items;
    await setOpening(t.db, who.last, all({ lesson: a }));
    await setModuleOpening(t.db, who.second, any({ lesson: b }, { module: who.module.id }));
    expect(await waitOf(who, who.last)).toMatchObject({
      condition: 'you finish "A" and (you finish "B" or you finish the module "Module 1")',
    });
    await launch(who, a);
    expect(await waitOf(who, who.last)).toBeDefined();
    await launch(who, b);
    expect(await waitOf(who, who.last)).toBeUndefined();
  });

  it('waits for its day too, and that is said first', async () => {
    const who = await course();
    const [a] = who.items;
    await setOpening(t.db, who.last, { opensAfterDays: 1, ...all({ lesson: a }) });
    expect(await waitOf(who, who.last)).toMatchObject({
      id: who.last,
      opensAt: expect.any(String),
    });
    await launch(who, a);
    expect(await launch(who, who.last)).toBe('opens_after');
    await setOpening(t.db, who.last, { opensAfterDays: 0, ...all({ lesson: a }) });
    expect(await launch(who, who.last)).toBe('launched');
  });

  it('still counts, so nobody finishes the course without it', async () => {
    const who = await course();
    const [a, b] = who.items;
    await setOpening(t.db, who.last, all({ lesson: a }, { lesson: b }));
    await launch(who, a);
    await launch(who, b);
    expect(await finishedAt(t.db, who.id)).toBeNull();
    await launch(who, who.last);
    expect(await finishedAt(t.db, who.id)).toBeInstanceOf(Date);
  });

  it('stays open to who started it before its author asked for more', async () => {
    const who = await course();
    await launch(who, who.last);
    await setOpening(t.db, who.last, all({ lesson: who.items[0] }));
    expect(await waitOf(who, who.last)).toBeUndefined();
    expect(await launch(who, who.last)).toBe('launched');
  });

  it('does not wait for the work of somebody else', async () => {
    const [who, other] = [await course(), await course()];
    await launch(other, other.items[0]);
    // An id of another course asks for nothing, and lets nobody in by what was done there.
    await setOpening(t.db, who.last, any({ lesson: who.items[0] }, { lesson: other.items[0] }));
    expect(await waitOf(who, who.last)).toMatchObject({ id: who.items[0] });
  });
});

describe('a condition nobody can meet falls away when', () => {
  interface Way {
    name: string;
    of: (who: Course) => OpeningCondition;
    away: (who: Course) => Promise<unknown>;
  }
  const lesson = ({ items }: Course) => ({ lesson: items[0] });
  const module = (who: Course) => ({ module: who.module.id });
  const nothing = () => Promise.resolve();
  const ways: Way[] = [
    { name: 'its lesson is taken out', of: lesson, away: (w) => hideItem(t.db, w.items[0]) },
    { name: 'its lesson is hidden', of: lesson, away: (w) => setHidden(t.db, w.items[0]) },
    {
      name: 'its lesson gives no score',
      of: (who) => ({ ...lesson(who), percent: 50 }),
      away: nothing,
    },
    {
      name: 'the module of its lesson is hidden',
      of: lesson,
      away: (w) => setModuleHidden(t.db, w.module.id),
    },
    {
      name: 'its module is hidden',
      of: module,
      away: (w) => setModuleHidden(t.db, w.module.id),
    },
    {
      name: 'its module has nothing left to do',
      of: module,
      away: (w) => Promise.all(w.items.map((id) => hideItem(t.db, id))),
    },
  ];

  it.each(ways)('$name', async ({ of, away }) => {
    const who = await course();
    await setOpening(t.db, who.last, all(of(who)));
    await away(who);
    expect(await waitOf(who, who.last)).toBeUndefined();
  });

  it.each(ways.slice(0, 3))('$name, and another one still holds', async ({ of, away }) => {
    const who = await course();
    await setOpening(t.db, who.last, any(of(who), { lesson: who.items[1] }));
    await away(who);
    expect(await waitOf(who, who.last)).toMatchObject({ id: who.items[1] });
  });
});

describe('a score', () => {
  const PERCENT = 80;

  async function scored(item: Parameters<typeof seedItem>[3]) {
    const who = await seedInModules(t.db, org, [
      { ...item, title: 'Quiz' },
      { ...opened, title: 'Last' },
    ]);
    const [quiz, last] = who.items;
    await setOpening(t.db, last, all({ lesson: quiz, percent: PERCENT }));
    return { who, quiz, last };
  }

  const cases: [string, Partial<ScormResult>, boolean][] = [
    ['enough', { success: 'passed', scoreScaled: 0.8 }, true],
    ['enough in a lesson that was failed', { success: 'failed', scoreScaled: 0.9 }, true],
    ['a little too low', { success: 'passed', scoreScaled: 0.7999 }, false],
    ['still being counted', { success: 'unknown', scoreScaled: 0.95 }, false],
    ['points out of nobody knows how many', { success: 'passed', scoreRaw: 90 }, false],
  ];
  it.each(cases)('of a SCORM lesson: %s', async (_, result, opens) => {
    const { who, quiz, last } = await scored(SCORM_ITEM);
    await seedScormPackage(t.db, org, who.courseId, { target: { itemId: quiz } });
    expect(await waitOf(who, last)).toEqual({
      ...{ id: quiz, title: 'Quiz', alternatives: [quiz] },
      condition: 'you score at least 80% in "Quiz"',
    });
    const { tokenHash } = await launchScorm(t.db, who, { itemId: quiz });
    await commitCounting(t.db, tokenHash, {}, result);
    expect((await waitOf(who, last)) === undefined).toBe(opens);
  });

  it('that was too low keeps the order of the course: a better try opens the next one', async () => {
    const { who, quiz, last } = await scored(SCORM_ITEM);
    await seedScormPackage(t.db, org, who.courseId, { target: { itemId: quiz } });
    const after = await seedItem(t.db, who.module, 2, { ...opened, title: 'After' });
    await t.db
      .update(schema.courses)
      .set({ inOrder: true })
      .where(eq(schema.courses.id, who.courseId));
    const { tokenHash } = await launchScorm(t.db, who, { itemId: quiz });
    await commitCounting(t.db, tokenHash, {}, { completed: true, settled: true, scoreScaled: 0.1 });
    expect(await launch(who, last)).toBe('opens_after');
    expect(await launch(who, after)).toBe('opens_after');
  });

  const SHARE = { scaled: 0.8, raw: null, min: null, max: null };
  const FEW = { scaled: null, raw: 15, min: 0, max: 20 };
  const failedWith = (score: object) => ({ passed: null, failed: { at: 'then', score } });

  it.each([
    ['its share', failedWith(SHARE), true],
    ['its points', failedWith({ ...FEW, raw: 17 }), true],
    ['too few points', failedWith(FEW), false],
    ['points without bounds', failedWith({ ...SHARE, scaled: null, raw: 90 }), false],
    ['a pass with too few points', { passed: { at: 'now', score: FEW }, failed: null }, true],
    ['a pass without a score', { passed: { at: 'now', score: null }, failed: null }, true],
    ['its end, without a score', { completedAt: 'now', moveOn: 'Completed' }, true],
    ['its end, when it has to be passed', { completedAt: 'now', moveOn: 'Passed' }, false],
    ['its end, when it needs both', { completedAt: 'now', moveOn: 'CompletedAndPassed' }, false],
    ['a visit, when nothing is asked', { completedAt: null, moveOn: 'NotApplicable' }, false],
  ])('of a cmi5 lesson by %s', async (_, unit, opens) => {
    const { who, quiz, last } = await scored({ ...SCORM_ITEM, kind: 'cmi5' });
    const [attempt] = await t.db
      .insert(schema.attempts)
      .values({ organisationId: org, enrolmentId: who.id, itemId: quiz, number: 2 })
      .returning();
    const packageId = crypto.randomUUID();
    await t.db.insert(schema.cmi5Packages).values({
      ...{ id: packageId, organisationId: org, courseId: who.courseId, itemId: quiz, version: 1 },
      ...{ title: 'Quiz', structure: {}, fileCount: 1, totalBytes: 1, storagePrefix: 'cmi5/' },
    });
    const registration = (record: unknown) => ({
      ...{ id: crypto.randomUUID(), attemptId: attempt.id, organisationId: org, packageId, record },
    });
    const record = { aus: [unit] };
    await t.db.insert(schema.cmi5Registrations).values(registration(record));
    expect((await waitOf(who, last)) === undefined).toBe(opens);
    // Text that the database keeps and cannot read again is no score, and no error.
    const odd = sql`${`{"aus":[{"passed":null,"failed":null,"said":"\\u0000"}]}`}::json`;
    await t.db.update(schema.cmi5Registrations).set({ record: odd });
    expect(await waitOf(who, last)).toBeDefined();
  });

  it.each([
    ['the best try, while more are left', { passPercent: 90 }, [85, 20], false, true],
    ['no try that is good enough', { passPercent: 90 }, [20, 79], false, false],
    ['a pass, which gives no more tries', { passPercent: 60 }, [70], true, true],
    ['a try below a lower pass mark', { passPercent: 60 }, [50], false, false],
  ])('of a lesson of questions: %s', async (_, set, scores, passed, opens) => {
    const { who, quiz, last } = await scored(questionsItem(set));
    const completedAt = passed ? new Date() : null;
    const [attempt] = await t.db
      .insert(schema.attempts)
      .values({ organisationId: org, enrolmentId: who.id, itemId: quiz, number: 2, completedAt })
      .returning();
    await t.db.insert(schema.questionTries).values(
      scores.map((score, at) => ({
        ...{ ...questionTry(org, attempt.id), number: at + 1 },
        ...{ passPercent: set.passPercent, score, passed: score >= set.passPercent },
      })),
    );
    const wait = await waitOf(who, last);
    expect(wait === undefined).toBe(opens);
    // Never more than what passes the lesson.
    const asked = Math.min(PERCENT, set.passPercent);
    expect(wait?.condition).toBe(opens ? undefined : `you score at least ${asked}% in "Quiz"`);
  });

  it.each([
    ['graded', { scoreGiven: 8, gradingProgress: 'FullyGraded' }, true],
    ['too low', { scoreGiven: 7, gradingProgress: 'FullyGraded' }, false],
    ['not graded yet', { scoreGiven: 9, gradingProgress: 'Pending' }, false],
  ])('of an outside tool: %s', async (_, result, opens) => {
    const { id: toolId } = await seedLtiTool(t.db, org);
    const { who, quiz, last } = await scored(toolItem(toolId));
    const [attempt] = await t.db
      .insert(schema.attempts)
      .values({ organisationId: org, enrolmentId: who.id, itemId: quiz, number: 2 })
      .returning();
    const [line] = await t.db
      .insert(schema.ltiLineItems)
      .values({ organisationId: org, toolId, itemId: quiz })
      .returning();
    await t.db.insert(schema.ltiResults).values({
      ...{ organisationId: org, lineItemId: line.id, userId: who.userId, attemptId: attempt.id },
      ...{ scoreMaximum: 10, activityProgress: 'Completed', scoredAt: new Date(), ...result },
    });
    expect((await waitOf(who, last)) === undefined).toBe(opens);
  });
});

it('lifts the order of a course where the two would keep each other closed', async () => {
  const who = await course();
  const [a, b] = who.items;
  await setOpening(t.db, a, all({ lesson: b }));
  await t.db
    .update(schema.courses)
    .set({ inOrder: true })
    .where(eq(schema.courses.id, who.courseId));
  expect(await launch(who, a)).toBe('opens_after');
  expect(await launch(who, b)).toBe('launched');
  expect(await launch(who, a)).toBe('launched');
});

it('tells an author in a preview which lessons are enough', async () => {
  const who = await course();
  const [a, b] = who.items;
  await setOpening(t.db, who.last, any({ lesson: a }, { lesson: b, percent: 50 }, { lesson: b }));
  const outline = await t.db.transaction((tx) => previewOutline(tx, who));
  expect(outline?.modules[1].items[0]).toMatchObject({
    hasPrerequisites: true,
    opensAfter: { condition: 'you finish "A" or you finish "B"', enough: [[a], [b]] },
  });
});
