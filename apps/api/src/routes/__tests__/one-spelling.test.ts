import { schema } from '@open-lms/db';
import { seedCourse, seedUnit } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

// Two names that look the same on a page. How many spaces are in one is not shown there.
const PLAIN = 'Sales Caf\u00e9 EU';
const LOOKS_THE_SAME = [
  ['two spaces', 'Sales  Caf\u00e9 EU'],
  ['a no-break space', 'Sales\u00a0Caf\u00e9 EU'],
  ['a letter and its accent apart', 'Sales Cafe\u0301 EU'],
] as const;
const OLD = LOOKS_THE_SAME[0][1];

let w: World;
let admin: Actor;

beforeAll(async () => {
  w = await openWorld();
});
afterAll(() => w.close());
beforeEach(async () => {
  await w.db.delete(schema.courses);
  await w.db.delete(schema.orgUnits);
  admin = await w.actor(['admin']);
});

describe('a team', () => {
  const add = (name: string, more: object = {}) =>
    admin.call('post', '/org-units', { name, kind: 'team', ...more });
  const change = (id: string, body: object) => admin.call('patch', `/org-units/${id}`, body);
  const old = (name: string, parentId?: string) => seedUnit(w.db, w.org, { name, parentId });

  it.each(LOOKS_THE_SAME)('typed with %s has the one spelling', async (_how, typed) => {
    expect(await add(typed)).toMatchObject({ status: 201, body: { name: PLAIN } });
    expect(await add(PLAIN)).toMatchObject({ status: 409 });
    expect(await add(typed.toUpperCase())).toMatchObject({ status: 409 });
  });

  it.each(LOOKS_THE_SAME)('from before with %s is met by a new one', async (_how, stored) => {
    await old(stored);
    expect(await add(PLAIN)).toMatchObject({ status: 409 });
    const other = await old('Support');
    expect(await change(other, { name: PLAIN })).toMatchObject({ status: 409 });
  });

  it('from before keeps its name while something else is changed, also beside another', async () => {
    const [one, other] = [await old(OLD), await old(PLAIN)];
    const kept = { status: 200, body: { name: OLD, kind: 'division' } };
    expect(await change(one, { name: OLD, kind: 'division' })).toMatchObject(kept);
    expect(await change(other, { name: PLAIN, kind: 'division' })).toMatchObject({ status: 200 });
    const capitals = await change(other, { name: PLAIN.toUpperCase() });
    expect(capitals).toMatchObject({ status: 200, body: { name: PLAIN.toUpperCase() } });
  });

  it('cannot be moved beside one that looks the same', async () => {
    const parent = await old('Head office');
    await old(OLD, parent);
    const top = await old(PLAIN);
    expect(await change(top, { parentId: parent })).toMatchObject({ status: 409 });
  });

  it('may still not have a line break or a tab in its name', async () => {
    expect(await add('Sales\nEU')).toMatchObject({ status: 400 });
    expect(await add('Sales\tEU')).toMatchObject({ status: 400 });
  });
});

describe('a category', () => {
  const add = async (category: string) => {
    const res = await admin.call('post', '/courses', { title: 'Any', category });
    expect(res.status).toBe(201);
    return res.body as { id: string; category: string };
  };
  const change = (id: string, body: object) => admin.call('patch', `/courses/${id}`, body);
  const old = (category: string) => seedCourse(w.db, w.org, { category });
  const listed = async (category: string) => {
    const res = await admin.call('get', `/courses?category=${encodeURIComponent(category)}`);
    return (res.body as { items: unknown[] }).items.length;
  };
  const all = async () => {
    const res = await admin.call('get', '/course-categories');
    const { items } = res.body as { items: { category: string; count: number }[] };
    return items.map(({ category, count }) => [category, count]);
  };

  it.each(LOOKS_THE_SAME)('typed with %s has the one spelling', async (_how, typed) => {
    expect((await add(typed)).category).toBe(PLAIN);
    expect((await add(typed)).category).toBe(PLAIN);
    const course = await add('Support');
    expect(await change(course.id, { category: typed })).toMatchObject({
      body: { category: PLAIN },
    });
    expect(await all()).toEqual([[PLAIN, 3]]);
  });

  it.each(LOOKS_THE_SAME)('from before with %s takes the new courses', async (_how, stored) => {
    await old(stored);
    expect((await add(PLAIN)).category).toBe(stored);
    expect((await add(PLAIN.toUpperCase())).category).toBe(stored);
    expect(await all()).toEqual([[stored, 3]]);
    expect(await listed(stored)).toBe(3);
  });

  it('from before stays beside another, and each can be chosen', async () => {
    const [one, other] = [await old(OLD), await old(PLAIN)];
    const same = await change(one, { title: 'New', category: OLD });
    expect(same).toMatchObject({ status: 200, body: { title: 'New', category: OLD } });
    expect(await change(other, { category: OLD })).toMatchObject({ body: { category: OLD } });
    expect(await change(other, { category: PLAIN })).toMatchObject({ body: { category: OLD } });
    await old(PLAIN);
    expect(await change(other, { category: PLAIN })).toMatchObject({ body: { category: PLAIN } });
  });

  it('stays as typed where the one spelling would be too long to store', async () => {
    // Unicode takes this letter apart, so sixty of them would be too many to store.
    const name = '\u0958'.repeat(60);
    expect((await add(name)).category).toBe(name);
  });

  describe('that gets another name', () => {
    const rename = (from: string, to: string, more: object = {}) =>
      admin.call('patch', '/course-categories', { from, to, ...more });

    it('has the one spelling, and can be found by its old one', async () => {
      const { id } = await add('Support');
      expect(await rename('Support', OLD)).toMatchObject({ body: { category: PLAIN } });
      await w.db.update(schema.courses).set({ category: OLD }).where(eq(schema.courses.id, id));
      const tidy = { status: 200, body: { category: PLAIN, courses: 1, merged: false } };
      expect(await rename(OLD, PLAIN)).toMatchObject(tidy);
    });

    it('meets one that looks the same, and becomes one with it when asked', async () => {
      await old(OLD);
      await add('Support');
      expect(await rename('Support', PLAIN)).toMatchObject({ status: 409 });
      const merged = await rename('Support', PLAIN, { merge: true });
      expect(merged).toMatchObject({ body: { category: OLD, courses: 1, merged: true } });
    });

    it('can change its capitals, or join the other, where two look the same', async () => {
      await old(OLD);
      await old(PLAIN);
      const capitals = PLAIN.toUpperCase();
      const changed = { status: 200, body: { category: capitals, courses: 1, merged: false } };
      expect(await rename(PLAIN, capitals)).toMatchObject(changed);
      expect(await rename(OLD, capitals)).toMatchObject({ status: 409 });
      const merged = await rename(OLD, capitals, { merge: true });
      expect(merged).toMatchObject({ body: { category: capitals, courses: 1, merged: true } });
    });
  });
});
