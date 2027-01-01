import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BULK_DUE_CHANGED,
  BULK_DUE_LIMITS,
  BulkDueCheck,
  BulkDueSaved,
  ErrorBody,
} from '@open-lms/contracts';
import { seedCourse, stored } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const due = { kind: 'fixed', at: '2990-06-01T23:59:59.000Z' };

let w: World;
let admin: Actor;

beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['admin']);
});
afterAll(async () => {
  await w.close();
});

async function courseOf(count: number) {
  const courseId = await seedCourse(w.db, w.org);
  const people = await Promise.all(Array.from({ length: count }, async () => (await w.actor()).id));
  for (const id of people) {
    await admin.call('put', `/courses/${courseId}/enrolments/${id}`);
  }
  return { at: `/courses/${courseId}/due-dates`, people };
}
const dueOf = async (userId: string) => (await stored.enrolmentsOf(w.db, userId))[0].dueAt;

describe('changing the due date of many people', () => {
  it('counts them first, changes them all, and nothing when it is sent again', async () => {
    const { at, people } = await courseOf(3);
    const who = { people: people.slice(0, 2) };
    const checked = await admin.call('post', `${at}/check`, { due, who });
    expect(checked.status).toBe(200);
    const { changes, seen } = BulkDueCheck.parse(checked.body);
    expect(changes).toBe(2);
    expect(await dueOf(people[0])).toBeNull();

    const saved = await admin.call('post', at, { due, who, seen });
    expect(BulkDueSaved.parse(saved.body).changed).toBe(2);
    const dates = await Promise.all(people.map(dueOf));
    expect(dates).toEqual([new Date(due.at), new Date(due.at), null]);
    const again = await admin.call('post', at, { due, who, seen });
    expect(BulkDueSaved.parse(again.body)).toMatchObject({ changed: 0, left: { alreadySo: 2 } });
  });

  it('counts apart who keeps an earlier date that a rule gives them', async () => {
    const { at, people } = await courseOf(1);
    const rule = { kind: 'fixed', at: '2985-03-01T23:59:59.000Z' };
    const rules = at.replace('due-dates', 'enrolment-rules');
    const made = await admin.call('post', rules, { target: { kind: 'organisation' }, due: rule });
    expect(made.status).toBeLessThan(300);
    const who = { people };
    const look = async (date: object) =>
      BulkDueCheck.parse((await admin.call('post', `${at}/check`, { due: date, who })).body);
    expect(await look({ kind: 'fixed', at: '2984-01-01T23:59:59.000Z' })).toMatchObject({
      changes: 1,
      keepEarlier: 0,
    });
    const { changes, keepEarlier, seen } = await look(due);
    expect([changes, keepEarlier]).toEqual([1, 1]);
    const saved = await admin.call('post', at, { due, who, seen });
    expect(BulkDueSaved.parse(saved.body)).toMatchObject({ changed: 1, keepEarlier: 1 });
  });

  it('is refused as a whole when the people are not those of the check', async () => {
    const { at, people } = await courseOf(2);
    const who = { status: 'all' };
    const { body } = await admin.call('post', `${at}/check`, { due, who });
    await admin.call('delete', at.replace('due-dates', `enrolments/${people[0]}`));
    const res = await admin.call('post', at, { due, who, seen: BulkDueCheck.parse(body).seen });
    expect(res.status).toBe(409);
    expect(ErrorBody.parse(res.body).error.details).toMatchObject([{ path: BULK_DUE_CHANGED }]);
    expect(await dueOf(people[1])).toBeNull();
  });

  it('refuses what cannot be a change of many dates', async () => {
    const { at, people } = await courseOf(1);
    const check = async (change: object) =>
      (await admin.call('post', `${at}/check`, { due, who: { people }, ...change })).status;
    expect(await check({ due: { kind: 'fixed', at: '2020-01-01T23:59:59.000Z' } })).toBe(400);
    expect(await check({ due: { kind: 'relative', days: 3 } })).toBe(400);
    expect(await check({ who: { people: [] } })).toBe(400);
    const many = Array.from({ length: BULK_DUE_LIMITS.people + 1 }, () => crypto.randomUUID());
    expect(await check({ who: { people: many } })).toBe(400);
    expect(await check({ who: { status: 'all', unitId: crypto.randomUUID() } })).toBe(404);
    expect(await check({ who: { status: 'all', groupId: crypto.randomUUID() } })).toBe(404);
    const nowhere = `/courses/${crypto.randomUUID()}/due-dates/check`;
    expect((await admin.call('post', nowhere, { due, who: { people } })).status).toBe(404);
  });

  it('is refused to everyone who may not change one due date', async () => {
    const { at, people } = await courseOf(1);
    const body = { due, who: { people } };
    for (const role of ['manager', 'author', 'auditor'] as const) {
      const actor = await w.actor([role]);
      expect((await actor.call('post', `${at}/check`, body)).status).toBe(403);
      expect((await actor.call('post', at, { ...body, seen: 'a key' })).status).toBe(403);
    }
  });
});
