import { Course, ErrorBody, SpreadsheetCheckResponse } from '@open-lms/contracts';
import { seedCourse, seedOrganisation } from '@open-lms/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const LIMIT = 200;
const FILE = [
  'course,description,category,module,lesson,kind,address',
  'Water,,One too many,,Three,,https://example.org/a',
].join('\r\n');

let w: World;
let org: string;
let author: Actor;

beforeAll(async () => {
  w = await openWorld();
});
beforeEach(async () => {
  org = await seedOrganisation(w.db);
  author = await w.actor(['author'], org);
  await w.db.execute(sql`insert into courses (organisation_id, title, category)
    select ${org}::uuid, 'Course ' || n, 'Subject ' || n from generate_series(1, ${LIMIT}::int) n`);
});
afterAll(() => w.close());

async function sendFile() {
  const send = (path: string) => author.upload(path, Buffer.from(FILE), 'text/csv', 'post');
  const { checked } = SpreadsheetCheckResponse.parse(
    (await send('/courses/spreadsheet/check')).body,
  );
  return send(`/courses/spreadsheet?send=${checked?.send}&seen=${checked?.seen}`);
}

describe('a company with 200 categories', () => {
  const WAYS = {
    'a new course': () =>
      author.call('post', '/courses', { title: 'New', category: 'One too many' }),
    'a course that is moved': async () => {
      const id = await seedCourse(w.db, org, { category: 'Subject 1' });
      return author.call('patch', `/courses/${id}`, { category: 'One too many' });
    },
    'a file of courses': sendFile,
  };

  it.each(Object.entries(WAYS))('answers %s in another one with the limit', async (_name, way) => {
    const res = await way();
    expect(res.status).toBe(409);
    expect(ErrorBody.parse(res.body).error).toMatchObject({
      code: 'company_categories_limit',
      limit: LIMIT,
      message:
        'This LMS has a limit of 200 course categories. Deleted courses count until they are gone for good. Choose a category that is there.',
    });
  });

  it('still takes a course into one of them', async () => {
    const res = await author.call('post', '/courses', { title: 'New', category: 'subject 1' });
    expect(res.status).toBe(201);
    expect(Course.parse(res.body).category).toBe('subject 1');
  });
});

describe('a new course sent with a key to a company with 200 categories', () => {
  const send = (category: string, key: string) =>
    author.call('post', '/courses', { title: 'New', category, key });

  it('answers another category with the limit, not with a plain conflict', async () => {
    const res = await send('One too many', crypto.randomUUID());

    expect(res.status).toBe(409);
    expect(ErrorBody.parse(res.body).error.code).toBe('company_categories_limit');
  });

  it('answers a try sent again with a new category with the course as it is', async () => {
    const key = crypto.randomUUID();
    await send('Subject 1', key);

    const again = await send('One too many', key);

    expect(again.status).toBe(201);
    expect(Course.parse(again.body).category).toBe('Subject 1');
  });
});
