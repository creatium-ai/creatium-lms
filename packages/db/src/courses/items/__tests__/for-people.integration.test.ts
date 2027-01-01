import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  finishedAt,
  saveItems,
  seedInModules,
  setModuleOpening,
  setOpening,
  type InModules,
} from '../../../__tests__/course-item-seeds.js';
import { seedGroup, seedMember } from '../../../__tests__/groups.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { madeField } from '../../../own-fields/__tests__/seeds.js';
import * as schema from '../../../schema.js';
import { lessonsNotFor } from '../../people-rules/not-for.js';
import { FOR_OTHERS, type OpensFor, type PeopleCondition } from '../for-people.js';
import { launchItem } from '../launch.js';
import { isOpen } from '../opening.js';
import { findMyOutline } from '../outline.js';

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const opened = { completionRule: 'on_open' } as const;
const rule = (match: OpensFor['match'], ...conditions: PeopleCondition[]) => ({
  opensFor: { match, conditions },
});
const all = (...conditions: PeopleCondition[]) => rule('all', ...conditions);

const course = () =>
  seedInModules(t.db, org, [
    { ...opened, title: 'A' },
    { ...opened, title: 'B' },
  ]);
const joins = (who: InModules, groupId: string) =>
  seedMember(t.db, { organisationId: org, groupId, userId: who.userId });
const aField = (kind: 'text' | 'choice') =>
  madeField(
    t.db,
    { organisationId: org, id: null, requestId: null },
    kind === 'choice' ? { kind, options: ['Berlin', 'Oslo'] } : { kind },
    { limit: 99, isReserved: () => false },
  );
const has = (
  who: InModules,
  fieldId: string,
  value: { textValue: string } | { optionId: string },
) =>
  t.db.insert(schema.personFieldValues).values({
    ...{ organisationId: org, userId: who.userId, fieldId, isUnique: false },
    ...{ kind: 'optionId' in value ? 'choice' : 'text', ...value },
  });

async function outlineOf(who: InModules) {
  const result = await findMyOutline(t.db, who);
  if (result.status !== 'found') {
    throw Error(result.status);
  }
  return result.outline;
}

/** Whether a lesson is open: in the outline, and by the one rule in a statement. They must agree. */
async function opens(who: InModules, itemId: string): Promise<boolean> {
  const { modules } = await outlineOf(who);
  const item = modules.flatMap(({ items }) => items).find(({ id }) => id === itemId);
  const [{ open }] = await t.db
    .select({ open: sql<boolean>`${isOpen()}` })
    .from(sql`course_items i join enrolments e on e.course_id = i.course_id`)
    .where(sql`i.id = ${itemId}::uuid and e.id = ${who.id}::uuid`);
  expect(open).toBe(item?.opensAfter === undefined);
  return open;
}

const launch = async (who: InModules, itemId: string) =>
  (await launchItem(t.db, { ...who, itemId })).status;

describe('a lesson for a group', () => {
  it('is closed to everyone else, who read nothing about the group', async () => {
    const who = await course();
    const [, b] = who.items;
    const group = await seedGroup(t.db, org, { name: 'Night shift' });
    await setOpening(t.db, b, all({ group }));
    const outline = await outlineOf(who);
    expect(outline.modules[0].items[1]).toMatchObject({
      optional: true,
      opensAfter: { id: b, title: 'B', alternatives: [], condition: FOR_OTHERS },
    });
    expect(JSON.stringify(outline)).not.toMatch(new RegExp(`Night shift|${group}`));
    expect(await opens(who, b)).toBe(false);
    expect(await launch(who, b)).toBe('opens_after');
    await joins(who, group);
    expect(await opens(who, b)).toBe(true);
    expect(await launch(who, b)).toBe('launched');
  });

  it('stays with who started it, also after they leave the group', async () => {
    const who = await course();
    const [, b] = who.items;
    const group = await seedGroup(t.db, org);
    await setOpening(t.db, b, all({ group }));
    await joins(who, group);
    await launch(who, b);
    await t.db.delete(schema.groupMembers).where(eq(schema.groupMembers.groupId, group));
    expect(await opens(who, b)).toBe(true);
    expect(await launch(who, b)).toBe('launched');
  });

  it('is for everyone once the group is removed', async () => {
    const who = await course();
    const [, b] = who.items;
    const group = await seedGroup(t.db, org);
    await setOpening(t.db, b, all({ group }));
    await t.db.delete(schema.groups).where(eq(schema.groups.id, group));
    expect(await opens(who, b)).toBe(true);
  });

  it('is not opened by a group of another company with that id', async () => {
    const who = await course();
    const [, b] = who.items;
    const other = await seedGroup(t.db, await seedOrganisation(t.db));
    await setOpening(t.db, b, all({ group: other }, { group: await seedGroup(t.db, org) }));
    expect(await opens(who, b)).toBe(false);
  });

  it('asks the same of every lesson in a module', async () => {
    const who = await course();
    const [a, b] = who.items;
    const group = await seedGroup(t.db, org);
    await setModuleOpening(t.db, who.module.id, all({ group }));
    expect([await opens(who, a), await opens(who, b)]).toEqual([false, false]);
    await joins(who, group);
    expect([await opens(who, a), await opens(who, b)]).toEqual([true, true]);
  });
});

describe('a lesson for who has something in a field', () => {
  it('opens for the same text, in any case', async () => {
    const who = await course();
    const [a, b] = who.items;
    const field = await aField('text');
    await setOpening(t.db, a, all({ field: field.id, is: 'berlin' }));
    await setOpening(t.db, b, all({ field: field.id, is: 'Berl' }));
    expect(await opens(who, a)).toBe(false);
    await has(who, field.id, { textValue: 'Berlin' });
    expect([await opens(who, a), await opens(who, b)]).toEqual([true, false]);
  });

  it('opens for a choice, and for everyone once that choice is gone', async () => {
    const who = await course();
    const [a, b] = who.items;
    const field = await aField('choice');
    const [berlin, oslo] = field.options;
    await setOpening(t.db, a, all({ field: field.id, is: berlin.id }));
    await setOpening(t.db, b, all({ field: field.id, is: oslo.id }));
    await has(who, field.id, { optionId: berlin.id });
    expect([await opens(who, a), await opens(who, b)]).toEqual([true, false]);
    await t.db.delete(schema.ownFieldOptions).where(eq(schema.ownFieldOptions.id, oslo.id));
    expect(await opens(who, b)).toBe(true);
  });

  it('needs all of them, or any one', async () => {
    const who = await course();
    const [a, b] = who.items;
    const [field, group] = [await aField('text'), await seedGroup(t.db, org)];
    const both = [{ group }, { field: field.id, is: 'Oslo' }];
    await setOpening(t.db, a, rule('all', ...both));
    await setOpening(t.db, b, rule('any', ...both));
    expect([await opens(who, a), await opens(who, b)]).toEqual([false, false]);
    await joins(who, group);
    expect([await opens(who, a), await opens(who, b)]).toEqual([false, true]);
    await has(who, field.id, { textValue: 'Oslo' });
    expect(await opens(who, a)).toBe(true);
  });
});

describe('a lesson for other people', () => {
  it('does not count, so the course is finished without it', async () => {
    const who = await course();
    const [a, b] = who.items;
    await setOpening(t.db, b, all({ group: await seedGroup(t.db, org) }));
    expect((await outlineOf(who)).itemCounts).toMatchObject({ total: 1, completed: 0 });
    await launch(who, a);
    expect(await finishedAt(t.db, who.id)).not.toBeNull();
  });

  it('counts for the people it is for', async () => {
    const who = await course();
    const [a, b] = who.items;
    const group = await seedGroup(t.db, org);
    await joins(who, group);
    await setOpening(t.db, b, all({ group }));
    expect((await outlineOf(who)).itemCounts).toMatchObject({ total: 2 });
    await launch(who, a);
    expect(await finishedAt(t.db, who.id)).toBeNull();
    await launch(who, b);
    expect(await finishedAt(t.db, who.id)).not.toBeNull();
  });

  it('finishes the course of who did the rest, once its author says so', async () => {
    const who = await course();
    const [a, b] = who.items;
    await launch(who, a);
    expect(await finishedAt(t.db, who.id)).toBeNull();
    const group = await seedGroup(t.db, org);
    await saveItems(t.db, who, (tx) =>
      tx.update(schema.courseItems).set(all({ group })).where(eq(schema.courseItems.id, b)),
    );
    expect(await finishedAt(t.db, who.id)).not.toBeNull();
  });

  it('is nothing that another lesson waits for, in the order or by a condition', async () => {
    const who = await course();
    const [a, b] = who.items;
    await setOpening(t.db, a, all({ group: await seedGroup(t.db, org) }));
    await t.db
      .update(schema.courses)
      .set({ inOrder: true })
      .where(eq(schema.courses.id, who.courseId));
    expect(await opens(who, b)).toBe(true);
    await setOpening(t.db, b, { opensWhen: { match: 'all', conditions: [{ lesson: a }] } });
    expect(await opens(who, b)).toBe(true);
    expect(await launch(who, b)).toBe('launched');
  });

  it('is named for the gradebook, for each learner apart', async () => {
    const [who, other] = [await course(), await course()];
    const [, b] = who.items;
    await setOpening(t.db, b, all({ group: await seedGroup(t.db, org) }));
    const found = await lessonsNotFor(t.db, org, [who.id, other.id]);
    expect(found).toEqual(new Map([[who.id, new Set([b])]]));
    expect((await lessonsNotFor(t.db, await seedOrganisation(t.db), [who.id])).size).toBe(0);
  });
});
