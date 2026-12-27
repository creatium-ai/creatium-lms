import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import * as schema from '../../schema.js';
import { setPublished, updateCourse, type NewCourse } from '../authoring.js';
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
  const link = (contentUrl: string) =>
    ({ kind: 'link', contentUrl, completionRule: 'on_open' }) as const;
  const first = course('Safety', { content: link('https://example.com/old') });
  const later = { title: 'Safety, second edition', content: link('https://example.com/new') };
  const found = async (id: string) =>
    (await t.db.select().from(schema.courses).where(eq(schema.courses.id, id)))[0];

  it.each([
    ['its author, on a published course', () => me, true],
    ['its author, on a draft', () => me, false],
    ['a colleague, on a published course', () => colleague, true],
    ['a colleague, on a draft', () => colleague, false],
  ])('writes nothing when the first request arrives again after a change by %s', async (...run) => {
    const [, by, published] = run;
    const key = randomUUID();
    const { id } = await made(key, first);
    await updateCourse(t.db, by(), id, later);
    if (published) {
      await setPublished(t.db, by(), id, true);
    }
    const before = await found(id);

    const again = await send(key, first);

    expect(again).toMatchObject({ id, title: later.title, isNew: false, published });
    expect(await found(id)).toEqual(before);
  });

  it.each([true, false])(
    'writes nothing when the first request arrives last (published: %s)',
    async (published) => {
      const key = randomUUID();
      // The second try got through and made the course. The first one was still on its way.
      const { id } = await made(key, { ...first, ...later, category: 'Sales', inOrder: true });
      if (published) {
        await setPublished(t.db, me, id, true);
      }
      const before = await found(id);

      const late = await send(key, { ...first, coverPhoto: 'desk-sunset' });

      expect(late).toMatchObject({ id, title: later.title, isNew: false, published });
      expect(await found(id)).toEqual(before);
    },
  );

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
