import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  finishedAt,
  seedInModules,
  setModuleOpening,
  setOpening,
  type InModules,
} from '../../../__tests__/course-item-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { type Transaction } from '../../../audit.js';
import * as schema from '../../../schema.js';
import { type Database } from '../../../sign-in.js';
import { launchItem } from '../launch.js';
import { type Opening } from '../opening.js';
import { findMyOutline } from '../outline.js';

const { attempts, courses, enrolments } = schema;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const opened = { completionRule: 'on_open' } as const;
const course = (count = 1): Promise<InModules> =>
  seedInModules(
    t.db,
    org,
    Array.from({ length: count }, (_, at) => ({ ...opened, title: `Lesson ${at}` })),
  );
const inOrder = (who: InModules) =>
  t.db.update(courses).set({ inOrder: true }).where(eq(courses.id, who.courseId));
const launch = async (who: InModules, at: number) =>
  (await launchItem(t.db, { ...who, itemId: who.items[at] })).status;

async function lessonsOf(db: Database, who: InModules) {
  const result = await findMyOutline(db, who);
  if (result.status !== 'found') {
    throw Error(result.status);
  }
  return result.outline.modules.flatMap(({ items }) => items);
}

/** The time stands still in a transaction, so a test can be at a moment to the millisecond. */
async function nowIn(tx: Transaction): Promise<number> {
  const { rows } = (await tx.execute(
    sql`select floor(extract(epoch from now()) * 1000)::float8 as now`,
  )) as unknown as { rows: { now: number }[] };
  return Number(rows[0].now);
}

/** A date by how far it is from now, or by how many days after the start. */
interface Given {
  at?: number;
  days?: number;
}
interface Row {
  name: string;
  lesson?: Given;
  module?: Given;
  /** How long ago the learner was enrolled. */
  enrolled?: number;
  /** How far from now it opens. Null: it is open. */
  opens: number | null;
}

const RULES: Row[] = [
  { name: 'no date', opens: null },
  { name: 'a day to come', lesson: { at: DAY }, opens: DAY },
  { name: 'a moment before it', lesson: { at: 1 }, opens: 1 },
  { name: 'exactly at the moment', lesson: { at: 0 }, opens: null },
  { name: 'a day that has passed', lesson: { at: -DAY }, opens: null },
  { name: 'no days after the start', lesson: { days: 0 }, opens: null },
  { name: 'days after the start', lesson: { days: 3 }, enrolled: DAY, opens: 2 * DAY },
  { name: 'the last of those hours', lesson: { days: 3 }, enrolled: 3 * DAY - 1, opens: 1 },
  { name: 'exactly so many days later', lesson: { days: 3 }, enrolled: 3 * DAY, opens: null },
  { name: 'only its module has one', module: { at: DAY }, opens: DAY },
  { name: 'the later one, of the module', lesson: { at: HOUR }, module: { at: DAY }, opens: DAY },
  { name: 'the later one, its own', lesson: { at: DAY }, module: { days: 0 }, opens: DAY },
  { name: 'one passed, one to come', lesson: { at: -DAY }, module: { days: 5 }, opens: 5 * DAY },
  { name: 'both passed', lesson: { at: -DAY }, module: { at: -HOUR }, opens: null },
  // Half a year crosses a change of the clocks, which must not move it by an hour.
  { name: 'two years of days', lesson: { days: 730 }, opens: 730 * DAY },
  { name: 'days over a change of the clocks', lesson: { days: 182 }, opens: 182 * DAY },
];

const dateIn = (now: number, { at, days }: Given): Partial<Opening> => ({
  opensAt: at === undefined ? null : new Date(now + at),
  opensAfterDays: days ?? null,
});

describe.each(['UTC', 'America/New_York', 'Asia/Kolkata'])('with a database in %s', (zone) => {
  it.each(RULES)('$name', async ({ lesson = {}, module = {}, enrolled = 0, opens }) => {
    const who = await course();
    const [seen, now] = await t.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('timezone', ${zone}, true)`);
      const time = await nowIn(tx);
      await tx
        .update(enrolments)
        .set({ createdAt: new Date(time - enrolled) })
        .where(eq(enrolments.id, who.id));
      await setOpening(tx, who.items[0], dateIn(time, lesson));
      await setModuleOpening(tx, who.module.id, dateIn(time, module));
      return [await lessonsOf(tx, who), time];
    });
    const { opensAt, ...waits } = seen[0].opensAfter ?? {};
    const own = { id: who.items[0], title: 'Lesson 0', alternatives: [] };
    expect(waits).toEqual(opens === null ? {} : own);
    expect(opensAt ? Date.parse(opensAt) - now : null).toBe(opens);
  });
});

describe('a closed lesson', () => {
  const COMING = { opensAfterDays: 1 };

  it('does not open, and the ones beside it do', async () => {
    const who = await course(2);
    await setOpening(t.db, who.items[0], COMING);
    expect([await launch(who, 0), await launch(who, 1)]).toEqual(['opens_after', 'launched']);
  });

  it('is still required: the course is not finished before it opens', async () => {
    const who = await course(2);
    await setOpening(t.db, who.items[1], COMING);
    await launch(who, 0);
    expect(await finishedAt(t.db, who.id)).toBeNull();
    await setOpening(t.db, who.items[1]);
    await launch(who, 1);
    expect(await finishedAt(t.db, who.id)).toBeInstanceOf(Date);
  });

  it('holds up the ones after it in a course in order, with its day', async () => {
    const who = await course(3);
    await inOrder(who);
    await setOpening(t.db, who.items[1], COMING);
    await launch(who, 0);
    const [, closed, later] = await lessonsOf(t.db, who);
    const opensAt = expect.any(String);
    expect(closed.opensAfter).toMatchObject({ id: closed.id, alternatives: [], opensAt });
    expect(later.opensAfter).toEqual({
      ...{ id: closed.id, title: 'Lesson 1' },
      opensAt: closed.opensAfter?.opensAt,
    });
    expect([await launch(who, 1), await launch(who, 2)]).toEqual(['opens_after', 'opens_after']);
  });

  it('needs its turn as well as its day', async () => {
    const who = await course(2);
    await inOrder(who);
    await setOpening(t.db, who.items[1], { opensAfterDays: 0 });
    expect(await launch(who, 1)).toBe('opens_after');
    await launch(who, 0);
    expect(await launch(who, 1)).toBe('launched');
  });

  it('keeps what was done before its author moved the day', async () => {
    const who = await course(2);
    await launch(who, 0);
    const work = () => t.db.select().from(attempts).where(eq(attempts.itemId, who.items[0]));
    const before = await work();
    expect(before).toHaveLength(1);
    await setOpening(t.db, who.items[0], COMING);
    expect(await launch(who, 0)).toBe('opens_after');
    expect(await work()).toEqual(before);
    expect((await lessonsOf(t.db, who))[0]).toMatchObject({ state: 'completed' });
  });

  it('opens by the day of each learner', async () => {
    const who = await course();
    await setOpening(t.db, who.items[0], { opensAfterDays: 2 });
    expect(await launch(who, 0)).toBe('opens_after');
    await t.db
      .update(enrolments)
      .set({ createdAt: new Date(Date.now() - 2 * DAY) })
      .where(eq(enrolments.id, who.id));
    expect(await launch(who, 0)).toBe('launched');
  });
});

it.each([
  ['two answers at once', { opensAt: new Date(), opensAfterDays: 1 }],
  ['less than no days', { opensAfterDays: -1 }],
  ['more than two years', { opensAfterDays: 731 }],
])('cannot be stored with %s', async (_, opening) => {
  const who = await course();
  await expect(setOpening(t.db, who.items[0], opening)).rejects.toThrow();
  await expect(setModuleOpening(t.db, who.module.id, opening)).rejects.toThrow();
});
