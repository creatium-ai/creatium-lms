import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import * as schema from '../../schema.js';
import { setPublished, updateCourse, type NewCourse } from '../authoring.js';
import { MAX_COURSE_CATEGORIES } from '../category-limit.js';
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

describe('a course sent with a key, in a company with as many categories as it can have', () => {
  let full: PeopleActor;
  beforeAll(async () => {
    const other = await seedOrganisation(t.db);
    full = await seedActor(t.db, other, 'author');
    await t.db.execute(sql`insert into courses (organisation_id, title, category)
      select ${other}::uuid, 'Course ' || n, 'Subject ' || n
      from generate_series(1, ${MAX_COURSE_CATEGORIES}::int) n`);
  });
  const refusal = { kind: 'categories' };

  it('is refused with another one, and the same key makes it in one that is there', async () => {
    const key = randomUUID();
    await expect(send(key, course('Safety', { category: 'New' }), full)).rejects.toMatchObject(
      refusal,
    );

    const made = await send(key, course('Safety', { category: 'Subject 1' }), full);

    expect(made).toMatchObject({ category: 'Subject 1', isNew: true });
  });

  it('answers a try sent again with a new category, which it does not count', async () => {
    const key = randomUUID();
    await send(key, course('Safety', { category: 'Subject 2' }), full);

    const again = await send(key, course('Safety', { category: 'New' }), full);

    expect(again).toMatchObject({ category: 'Subject 2', isNew: false });
  });
});

describe('a course sent with a key and a category typed with other spaces and letters', () => {
  it('is filed under the one that is there', async () => {
    await send(randomUUID(), course('First', { category: 'Field Work' }));

    const made = await send(randomUUID(), course('Second', { category: 'Field   Work' }));

    expect(made).toMatchObject({ category: 'Field Work', isNew: true });
  });
});
