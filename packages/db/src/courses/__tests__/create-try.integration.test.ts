import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { seedVideo } from '../../__tests__/video-seeds.js';
import { type PeopleActor } from '../../people/types.js';
import * as schema from '../../schema.js';
import { updateCourse, type NewCourse } from '../authoring.js';
import { createCourseOnce } from '../create-try.js';
import { deleteCourse } from '../delete.js';

let t: OpenTestDb;
let org: string;
let me: PeopleActor;
let colleague: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  me = await seedActor(t.db, org, 'author');
  colleague = await seedActor(t.db, org, 'author');
});
afterAll(() => t.close());

const course = (title: string, over: Partial<NewCourse> = {}): NewCourse => ({
  title,
  description: null,
  content: null,
  ...over,
});
const send = async (key: string, sent: NewCourse, as = me) => {
  const result = await createCourseOnce(t.db, as, sent, key);
  if (typeof result !== 'object') {
    return result;
  }
  return { ...result.course, isNew: result.isNew };
};
const made = async (key: string, sent: NewCourse) =>
  (await send(key, sent)) as Exclude<Awaited<ReturnType<typeof send>>, string | undefined>;

describe('a course sent again with the same key', () => {
  it('is made once, and takes the name, category, picture and order sent last', async () => {
    const key = randomUUID();
    const first = await made(key, course('Safety', { coverPhoto: 'desk-sunset' }));

    const again = await made(
      key,
      course('Safety again', {
        category: 'Sales',
        thumbnailUrl: 'https://example.com/p.png',
        inOrder: true,
      }),
    );

    expect([first.isNew, again.isNew, again.id]).toEqual([true, false, first.id]);
    expect(again).toMatchObject({
      title: 'Safety again',
      category: 'Sales',
      thumbnailUrl: 'https://example.com/p.png',
      coverPhoto: null,
      inOrder: true,
    });
  });

  it('is left as it is once a colleague has changed it', async () => {
    const key = randomUUID();
    const { id } = await made(key, course('Mine'));
    await updateCourse(t.db, colleague, id, { title: 'Theirs' });

    expect(await send(key, course('Mine, longer'))).toMatchObject({ id, title: 'Theirs' });
  });

  it.each([
    ['an upload has begun', (id: string) => seedVideo(t.db, org, id)],
    [
      'it has lessons',
      (id: string) =>
        t.db.update(schema.courses).set({ hasModules: true }).where(eq(schema.courses.id, id)),
    ],
    [
      'it has content',
      (id: string) =>
        updateCourse(t.db, me, id, {
          content: { kind: 'link', contentUrl: 'https://example.com/a', completionRule: 'on_open' },
        }),
    ],
  ])('is left as it is once %s', async (_, happen) => {
    const key = randomUUID();
    const { id } = await made(key, course('Kept'));
    await happen(id);

    expect(await send(key, course('Kept, renamed'))).toMatchObject({ id, title: 'Kept' });
  });

  it('is not made again after it was deleted, also deleted for good', async () => {
    const key = randomUUID();
    const { id } = await made(key, course('Gone'));
    await deleteCourse(t.db, me, id);
    expect(await send(key, course('Gone'))).toBe('deleted');

    await t.db.delete(schema.courses).where(eq(schema.courses.id, id));
    expect(await send(key, course('Gone'))).toBe('deleted');
  });

  it('is another course for another person, and in another company', async () => {
    const key = randomUUID();
    const elsewhere = await seedActor(t.db, await seedOrganisation(t.db), 'author');
    const mine = await made(key, course('Separate'));

    const theirs = await send(key, course('Separate'), colleague);
    const away = await send(key, course('Separate'), elsewhere);

    const ids = [mine, theirs, away].map((sent) => (sent as { id: string }).id);
    expect(new Set(ids).size).toBe(3);
  });
});
