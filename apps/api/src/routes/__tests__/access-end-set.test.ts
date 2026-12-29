import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CourseProgress, EnrolledByHand, Enrolment, ErrorBody } from '@open-lms/contracts';
import { seedCourse, seedPerson } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let admin: Actor;

beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['admin']);
});

afterAll(async () => {
  await w.close();
});

const APRIL = '2990-04-10T23:59:59.000Z';
const MAY = '2990-05-10T23:59:59.000Z';
const fixed = (at: string) => ({ kind: 'fixed', at });

async function setUp() {
  const courseId = await seedCourse(w.db, w.org);
  const userId = await seedPerson(w.db, w.org);
  const path = `/courses/${courseId}/enrolments/${userId}`;
  const put = (body: object) => admin.call('put', path).send(body);
  const patch = (body: object) => admin.call('patch', path).send(body);
  return { courseId, put, patch };
}

const errorOf = (res: { status: number; body: unknown }) => {
  const { code, details } = ErrorBody.parse(res.body).error;
  return [res.status, code, details?.[0]?.path];
};

describe('the day access ends, over HTTP', () => {
  it('is set with the enrollment, moved, cleared and shown in the report', async () => {
    const { courseId, put, patch } = await setUp();

    const added = EnrolledByHand.parse((await put({ endsAt: APRIL, endsAtWas: null })).body);
    expect(added.endsAt).toBe(APRIL);
    const rows = CourseProgress.parse(
      (await admin.call('get', `/progress/courses/${courseId}/learners`)).body,
    );
    expect(rows.items.map((row) => row.endsAt)).toEqual([APRIL]);

    const moved = Enrolment.parse((await patch({ endsAt: MAY, endsAtWas: APRIL })).body);
    expect(moved.endsAt).toBe(MAY);
    const cleared = Enrolment.parse((await patch({ endsAt: null, endsAtWas: MAY })).body);
    expect(cleared.endsAt).toBeNull();
  });

  it('answers a retry with what is there, and refuses a sender who saw something older', async () => {
    const { put, patch } = await setUp();
    await put({ endsAt: APRIL, endsAtWas: null });

    expect((await patch({ endsAt: APRIL, endsAtWas: null })).status).toBe(200);
    expect(errorOf(await patch({ endsAt: MAY, endsAtWas: null }))).toEqual([
      409,
      'conflict',
      undefined,
    ]);
    expect((await put({ endsAt: null, endsAtWas: MAY })).status).toBe(409);
  });

  it.each([
    ['an end without what the sender saw', { endsAt: APRIL }],
    ['a cleared end without what the sender saw', { endsAt: null }],
    ['what the sender saw without an end', { endsAtWas: APRIL }],
    ['nothing at all', {}],
  ])('takes %s for a bad request', async (_what, body) => {
    const { put, patch } = await setUp();
    await put({ endsAt: APRIL, endsAtWas: null });
    expect((await patch(body)).status).toBe(400);
  });

  it.each([{ endsAt: APRIL }, { endsAt: null }, { endsAtWas: null }])(
    'refuses enrolling with %o alone',
    async (body) => {
      const { put } = await setUp();
      expect((await put(body)).status).toBe(400);
    },
  );

  it.each([
    ['due date', { due: fixed(MAY) }, 'body.dueWas'],
    ['end', { endsAt: '2990-07-10T23:59:59.000Z', endsAtWas: null }, undefined],
  ])(
    'writes neither day when somebody else changed the %s meanwhile',
    async (_day, other, path) => {
      const { courseId, put, patch } = await setUp();
      await put({ due: fixed(APRIL) });
      await patch(other);
      const days = async () => {
        const url = `/progress/courses/${courseId}/learners`;
        const [row] = CourseProgress.parse((await admin.call('get', url)).body).items;
        return [row?.ownDueAt, row?.endsAt];
      };
      const theirs = await days();
      const june = '2990-06-10T23:59:59.000Z';

      const both = { due: fixed(june), dueWas: fixed(APRIL), endsAt: june, endsAtWas: null };
      expect(errorOf(await patch(both))).toEqual([409, 'conflict', path]);
      expect(await days()).toEqual(theirs);
    },
  );

  it('names the field it refuses', async () => {
    const { put, patch } = await setUp();
    await put({ due: fixed(APRIL) });
    const past = { endsAt: '2020-01-01T23:59:59.000Z', endsAtWas: null };
    expect(errorOf(await patch(past))).toEqual([400, 'validation_failed', 'body.endsAt']);
    const early = { endsAt: '2990-03-01T23:59:59.000Z', endsAtWas: null };
    expect(errorOf(await patch(early))).toEqual([400, 'validation_failed', 'body.endsAt']);
    await patch({ endsAt: APRIL, endsAtWas: null });
    expect(errorOf(await patch({ due: fixed(MAY) }))).toEqual([
      400,
      'validation_failed',
      'body.due.at',
    ]);
    expect((await patch({ due: fixed(MAY), endsAt: MAY, endsAtWas: APRIL })).status).toBe(200);
  });
});
