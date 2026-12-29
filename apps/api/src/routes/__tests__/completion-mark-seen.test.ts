import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ErrorBody } from '@open-lms/contracts';
import { seedCourse, stored } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const MINE = { day: '2026-12-01', reason: 'Attended the class on site' };
const THEIRS = { day: '2026-12-03', reason: 'Signed the attendance list' };

let w: World;
let admin: Actor;
let learnerId: string;
let at: string;

beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['admin']);
});
afterAll(() => w.close());
beforeEach(async () => {
  learnerId = (await w.actor()).id;
  const enrolment = `/courses/${await seedCourse(w.db, w.org)}/enrolments/${learnerId}`;
  await admin.call('put', enrolment);
  at = `${enrolment}/completion`;
});

const reasonNow = async () => (await stored.enrolmentsOf(w.db, learnerId))[0].completedReason;
const linesOfThem = () => w.logLines().filter(({ personId }) => personId === learnerId);

describe.each([
  ['a mark by somebody who saw none', 'put', { ...MINE, was: null }],
  ['a mark over one that was seen', 'put', { ...MINE, was: MINE }],
  ['an undo of one that was seen', 'delete', { was: MINE }],
] as const)('%s', (_what, method, body) => {
  it('is refused when another one stands now, and says which field moved', async () => {
    await admin.call('put', at, THEIRS);
    const res = await admin.call(method, at, body);
    expect(res.status).toBe(409);
    expect(ErrorBody.parse(res.body).error).toMatchObject({
      code: 'conflict',
      details: [{ path: 'body.was' }],
    });
    expect(await reasonNow()).toBe(THEIRS.reason);
    expect(linesOfThem()).toHaveLength(1);
    expect(JSON.stringify([res.body, w.logLines()])).not.toContain(THEIRS.reason);
  });
});

describe('a change that was saved already', () => {
  it('is no conflict when it is sent again, and is logged once', async () => {
    const send = async (method: 'put' | 'delete', body: object) => [
      (await admin.call(method, at, body)).status,
      (await admin.call(method, at, body)).status,
    ];
    expect(await send('put', { ...MINE, was: null })).toEqual([200, 200]);
    expect(await send('delete', { was: MINE })).toEqual([200, 200]);
    expect(linesOfThem()).toHaveLength(2);
  });
});

describe('without the mark that was seen', () => {
  it('is saved over whatever stands, and undone without a body', async () => {
    await admin.call('put', at, THEIRS);
    expect((await admin.call('put', at, MINE)).status).toBe(200);
    expect(await reasonNow()).toBe(MINE.reason);
    expect((await admin.call('delete', at)).status).toBe(200);
    expect((await admin.call('delete', at)).status).toBe(409);
  });
});

it.each([
  ['put', { ...MINE, was: { day: MINE.day } }],
  ['put', { ...MINE, was: { ...MINE, byName: 'Robin' } }],
  ['delete', { was: null }],
  ['delete', { was: { day: MINE.day } }],
  ['delete', MINE],
] as const)('%s refuses %j', async (method, body) => {
  expect((await admin.call(method, at, body)).status).toBe(400);
});
