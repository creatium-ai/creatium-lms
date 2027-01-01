import { asc, eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedInModules, type InModules } from '../../../__tests__/course-item-seeds.js';
import { seedGroup, seedMember } from '../../../__tests__/groups.js';
import { seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { madeField } from '../../../own-fields/__tests__/seeds.js';
import * as schema from '../../../schema.js';
import { isForThem, type OpensFor, type PeopleCondition } from '../for-people.js';
import { isRequired } from '../shown.js';
import { addUpEnrolment, settleCourse } from '../total.js';

const { attempts, courseItems, courseModules, enrolments, lessonMarks } = schema;
const { personFieldValues, users } = schema;
const ROUNDS = 60;
const PEOPLE = 12;

/** The same numbers each time, so that a round that fails does so again. */
function numbersFrom(seed: number): () => number {
  let now = seed;
  return () => {
    now = (now * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return now / 4_294_967_296;
  };
}
const next = numbersFrom(7);
const upTo = (most: number): number => Math.floor(next() * most);
const oneOf = <T>(list: readonly T[]): T => list[upTo(list.length)];

let t: OpenTestDb;
let who: InModules;
let modules: string[];
let asked: PeopleCondition[];
const people: string[] = [];

/** Another learner, in some groups and with some values, who began some lessons and has marks. */
async function addLearner(
  organisationId: string,
  groups: readonly string[],
  values: readonly (() => Partial<typeof personFieldValues.$inferInsert>)[],
): Promise<void> {
  const [{ userId }] = await t.db
    .insert(users)
    .values({ organisationId, email: `p${people.length}@example.test`, status: 'active' })
    .returning({ userId: users.id });
  const [{ id }] = await t.db
    .insert(enrolments)
    .values({ organisationId, userId, courseId: who.courseId })
    .returning({ id: enrolments.id });
  people.push(id);
  for (const groupId of groups.filter(() => next() < 0.5)) {
    await seedMember(t.db, { organisationId, groupId, userId });
  }
  for (const value of values.filter(() => next() < 0.7)) {
    const row = { organisationId, userId, isUnique: false, ...value() };
    await t.db.insert(personFieldValues).values(row as typeof personFieldValues.$inferInsert);
  }
  await t.db.insert(attempts).values({ organisationId, enrolmentId: id, number: 1 });
  // The first is begun by everyone: who began nothing is not counted.
  const begun = who.items.filter((_, place) => place === 0 || next() < 0.3);
  for (const [place, itemId] of begun.entries()) {
    const row = { organisationId, enrolmentId: id, itemId, number: place + 2, progress: 0.5 };
    const isDone = next() < 0.6;
    await t.db.insert(attempts).values({ ...row, completedAt: isDone ? new Date() : null });
  }
  for (const itemId of who.items.filter(() => next() < 0.3)) {
    const mark = { organisationId, enrolmentId: id, itemId, reason: 'On site' };
    await t.db.insert(lessonMarks).values(mark);
  }
}

beforeAll(async () => {
  t = await openTestDb();
  const organisationId = await seedOrganisation(t.db);
  const actor = { organisationId, id: null, requestId: null };
  const limits = { limit: 99, isReserved: () => false };
  who = await seedInModules(t.db, organisationId, [{}, {}, {}]);
  const second = await seedModule(t.db, { organisationId, courseId: who.courseId }, 1);
  who.items.push(await seedItem(t.db, second, 0), await seedItem(t.db, second, 1));
  modules = [who.module.id, second.id];
  const groups = [await seedGroup(t.db, organisationId), await seedGroup(t.db, organisationId)];
  const elsewhere = await seedGroup(t.db, await seedOrganisation(t.db));
  const text = await madeField(t.db, actor, { name: 'Site', kind: 'text' }, limits);
  const choice = await madeField(
    t.db,
    actor,
    { name: 'City', kind: 'choice', options: ['Oslo', 'Rome'] },
    limits,
  );
  const options = choice.options.map(({ id }) => id);
  const gone = crypto.randomUUID();
  asked = [
    ...[...groups, elsewhere, gone].map((group) => ({ group })),
    ...['north', 'NORTH', 'nowhere', gone].map((is) => ({ field: text.id, is })),
    ...[...options, options[0].toUpperCase(), gone].map((is) => ({ field: choice.id, is })),
    { field: gone, is: 'north' },
  ];
  for (let n = 0; n < PEOPLE; n += 1) {
    await addLearner(organisationId, groups, [
      () => ({ fieldId: text.id, kind: 'text', textValue: oneOf(['North', 'south']) }),
      () => ({ fieldId: choice.id, kind: 'choice', optionId: oneOf(options) }),
    ]);
  }
});
afterAll(() => t.close());

const aRule = (): OpensFor | null =>
  next() < 0.4
    ? null
    : {
        match: oneOf(['all', 'any']),
        conditions: Array.from({ length: 1 + upTo(3) }, () => oneOf(asked)),
      };

async function newRules(): Promise<void> {
  for (const id of who.items) {
    const change = { opensFor: aRule(), optional: next() < 0.2, hidden: next() < 0.1 };
    await t.db.update(courseItems).set(change).where(eq(courseItems.id, id));
  }
  for (const id of modules) {
    await t.db.update(courseModules).set({ opensFor: aRule() }).where(eq(courseModules.id, id));
  }
}

/** As if nobody had been counted yet. */
async function startOver(): Promise<void> {
  const ofCourse = sql`${attempts.itemId} is null`;
  await t.db.update(attempts).set({ progress: 0, completedAt: null }).where(ofCourse);
  await t.db.update(enrolments).set({ completedAt: null });
}

/** Who finished the course, in the same order. */
const finished = async (): Promise<boolean[]> => {
  const rows = await t.db
    .select({ completedAt: enrolments.completedAt })
    .from(enrolments)
    .where(inArray(enrolments.id, people))
    .orderBy(asc(enrolments.id));
  return rows.map(({ completedAt }) => completedAt !== null);
};

/** How far the course says each of them is. */
const progress = async (): Promise<number[]> => {
  const rows = await t.db
    .select({ progress: attempts.progress })
    .from(attempts)
    .where(sql`${attempts.itemId} is null`)
    .orderBy(asc(attempts.enrolmentId));
  return rows.map((row) => Number(row.progress.toFixed(5)));
};

/** The same from `isForThem`, which a launch and the outline ask of each lesson. */
async function expected(): Promise<number[]> {
  const { rows } = await t.db.execute<{ share: number }>(sql`
    select coalesce(sum(case when a.completed_at is null and m.item_id is null then a.progress
      else 1 end) filter (where i.id is not null) / nullif(count(i.id), 0), 0)::float8 as share
    from enrolments e
    left join course_items i on i.course_id = e.course_id and ${isRequired()}
      and ${isForThem(sql`i`, sql`e`)}
    left join attempts a on a.enrolment_id = e.id and a.item_id = i.id
    left join lesson_marks m on m.enrolment_id = e.id and m.item_id = i.id
    where e.id = any(${sql.param(people)}::uuid[])
    group by e.id order by e.id`);
  return rows.map(({ share }) => Number(share.toFixed(5)));
}

it('counts the same for everybody at once, for one learner, and lesson by lesson', async () => {
  const seen = new Set<number>();
  for (let round = 0; round < ROUNDS; round += 1) {
    await newRules();
    const right = await expected();
    await t.db.transaction((tx) => settleCourse(tx, who.courseId));
    expect(await progress(), `everybody, round ${round}`).toEqual(right);
    const isDone = right.map((share) => share === 1);
    expect(await finished(), `finished, round ${round}`).toEqual(isDone);
    await startOver();
    for (const id of people) {
      await addUpEnrolment(t.db, id);
    }
    expect(await progress(), `one by one, round ${round}`).toEqual(right);
    expect(await finished(), `finished one by one, round ${round}`).toEqual(isDone);
    await startOver();
    right.forEach((share) => seen.add(share));
  }
  // The rounds are not all alike.
  expect(seen.size).toBeGreaterThan(5);
  expect(seen).toContain(1);
});
