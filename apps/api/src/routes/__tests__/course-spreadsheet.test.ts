import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ErrorBody,
  IMPORT_CHANGED_SINCE,
  SPREADSHEET_LIMITS,
  SpreadsheetCheckResponse,
  SpreadsheetImportResponse,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const HEAD = 'course,description,category,module,lesson,kind,address';
const URL = 'https://example.org/a';
const csv = (...lines: string[]): string => [HEAD, ...lines].join('\r\n');
const FILE = csv(
  `"Café, bar",Grüße,Köln,Start,One,,${URL}`,
  `"Café, bar",,,Start,Two,coach,${URL}`,
  `Water,,,,Three,assessment,${URL}`,
);

let w: World;
let author: Actor;

beforeAll(async () => {
  w = await openWorld();
});
beforeEach(async () => {
  const [org] = await w.db.insert(schema.organisations).values({ name: 'Oak' }).returning();
  author = await w.actor(['author'], org.id);
});
afterAll(() => w.close());

const send = (path: string, file: string | Buffer, caller = author) =>
  caller.upload(path, Buffer.from(file), 'text/csv', 'post');
const CHECK = '/courses/spreadsheet/check';
const errorOf = (res: { body: unknown }) => ErrorBody.parse(res.body).error;

const check = async (file: string | Buffer, caller = author) => {
  const res = await send(CHECK, file, caller);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return SpreadsheetCheckResponse.parse(res.body);
};
const importAs = (
  checked: SpreadsheetCheckResponse['checked'],
  file: string | Buffer,
  caller = author,
) => send(`/courses/spreadsheet?send=${checked?.send}&seen=${checked?.seen}`, file, caller);
const made = async (res: Promise<{ status: number; body: unknown }>) => {
  const { status, body } = await res;
  expect(status, JSON.stringify(body)).toBe(200);
  return SpreadsheetImportResponse.parse(body);
};
const coursesOf = async ({ organisationId } = author) =>
  (await w.db.select().from(schema.courses)).filter((row) => row.organisationId === organisationId);

describe('checking a file of courses', () => {
  it('says what it would make, and makes nothing', async () => {
    const answer = await check(FILE);
    expect(answer).toMatchObject({
      encoding: 'utf-8',
      ignoredColumns: [],
      courses: [
        { title: 'Café, bar', modules: 1, lessons: 2, exists: false },
        { title: 'Water', modules: 1, lessons: 1, exists: false },
      ],
      faults: [],
      faultsLeftOut: 0,
    });
    expect(answer.checked).toBeDefined();
    expect(await coursesOf()).toEqual([]);
  });

  it('gives nothing to import with while there is a fault, and says where it is', async () => {
    const lines = Array.from({ length: 5 }, (_, at) => `Fire,,,,L${at},,${URL}`);
    const answer = await check(csv(...lines, 'Fire,,,,Six,,http://example.org'));
    expect(answer.faults).toEqual([{ line: 7, column: 'address', reason: 'not_https' }]);
    expect(answer.checked).toBeUndefined();
  });

  it('names the first faults and counts the others', async () => {
    const more = SPREADSHEET_LIMITS.faultsShown + 3;
    const lines = Array.from({ length: more }, (_, at) => `C${at % 3},,,,L${at},,`);
    const answer = await check(csv(...lines));
    expect(answer.faults).toHaveLength(SPREADSHEET_LIMITS.faultsShown);
    expect(answer.faultsLeftOut).toBe(3);
  });

  it('refuses a file that is too large, with the limit of this file', async () => {
    const res = await send(CHECK, Buffer.alloc(SPREADSHEET_LIMITS.bytes + 1, 'a'));
    expect(res.status).toBe(413);
    expect(errorOf(res).message).toContain(String(SPREADSHEET_LIMITS.bytes));
  });
});

describe('importing it', () => {
  it('makes drafts only, and warns of the titles the next time', async () => {
    const { checked } = await check(FILE);
    expect(await made(importAs(checked, FILE))).toEqual({ outcome: 'made', courses: 2 });
    const rows = await coursesOf();
    expect(rows).toHaveLength(2);
    expect(rows.every(({ published }) => !published)).toBe(true);
    expect(rows).toContainEqual(
      expect.objectContaining({ title: 'Café, bar', description: 'Grüße', category: 'Köln' }),
    );
    const again = await check(FILE);
    expect(again.courses.map(({ exists }) => exists)).toEqual([true, true]);
    expect(await made(importAs(again.checked, FILE))).toEqual({ outcome: 'made', courses: 2 });
    expect(await coursesOf()).toHaveLength(4);
  });

  it('makes nothing twice when the answer was lost and it is sent again', async () => {
    const { checked } = await check(FILE);
    await made(importAs(checked, FILE));
    expect(await made(importAs(checked, FILE))).toEqual({ outcome: 'already_made', courses: 2 });
    expect(await coursesOf()).toHaveLength(2);
  });

  it('knows it is the same send when it comes back in capitals', async () => {
    const { checked } = await check(FILE);
    await made(importAs(checked, FILE));
    const inCapitals = checked && { ...checked, send: checked.send.toUpperCase() };

    expect(await made(importAs(inCapitals, FILE))).toEqual({ outcome: 'already_made', courses: 2 });
    expect(await coursesOf()).toHaveLength(2);
  });

  it('saves only one of two tabs, also when the titles were here already', async () => {
    await made(importAs((await check(FILE)).checked, FILE));
    const [one, two] = [await check(FILE), await check(FILE)];
    expect(await made(importAs(one.checked, FILE))).toEqual({ outcome: 'made', courses: 2 });
    const second = await importAs(two.checked, FILE);
    expect(second.status).toBe(409);
    expect(errorOf(second).details?.[0].path).toBe(IMPORT_CHANGED_SINCE);
    // The first one, whose answer may have been lost, is still known.
    expect(await made(importAs(one.checked, FILE))).toMatchObject({ outcome: 'already_made' });
    expect(await coursesOf()).toHaveLength(4);
  });

  it('counts no deleted course, so one that came and was deleted since the check changes nothing', async () => {
    const [one, two] = [await check(FILE), await check(FILE)];
    const { id } = (await author.call('post', '/courses', { title: 'Water' })).body as {
      id: string;
    };
    expect((await author.call('delete', `/courses/${id}`)).status).toBe(200);
    const now = await check(FILE);
    expect(now.courses.map(({ exists }) => exists)).toEqual([false, false]);
    expect(now.checked?.seen).toBe(one.checked?.seen);

    expect(await made(importAs(one.checked, FILE))).toEqual({ outcome: 'made', courses: 2 });
    expect((await importAs(two.checked, FILE)).status).toBe(409);
  });

  it('refuses a file with a fault, names the line, and makes nothing', async () => {
    const { checked } = await check(FILE);
    const res = await importAs(checked, csv(`Fire,,,,One,,${URL}`, 'Fire,,,,=cmd,,'));
    expect(res.status).toBe(400);
    expect(errorOf(res).details).toEqual([
      { path: 'line.3.address', message: 'Fill in the address.' },
    ]);
    expect(res.text).not.toContain('=cmd');
    expect(await coursesOf()).toEqual([]);
  });

  it.each([
    ['the file is another one', async () => FILE.replace('Water', 'Wind')],
    [
      'a title is here now',
      async () => {
        await author.call('post', '/courses', { title: 'WATER' });
        return FILE;
      },
    ],
  ])('makes nothing when %s since the check', async (_what, change) => {
    const { checked } = await check(FILE);
    const file = await change();
    const before = await coursesOf();
    const res = await importAs(checked, file);
    expect(res.status).toBe(409);
    expect(errorOf(res).details?.[0].path).toBe(IMPORT_CHANGED_SINCE);
    expect(await coursesOf()).toEqual(before);
  });

  it("makes another company's own courses with the same key and file", async () => {
    const other = await w.actor(['author'], w.otherOrg);
    const { checked } = await check(FILE);
    await made(importAs(checked, FILE));
    expect(await made(importAs(checked, FILE, other))).toEqual({ outcome: 'made', courses: 2 });
    const [mine, theirs] = await Promise.all([coursesOf(), coursesOf(other)]);
    expect(theirs).toHaveLength(2);
    expect(mine.filter(({ id }) => theirs.some((row) => row.id === id))).toEqual([]);
  });

  it('is refused without the answer of a check', async () => {
    for (const query of ['', '?send=x&seen=y', `?send=${crypto.randomUUID()}`]) {
      expect((await send(`/courses/spreadsheet${query}`, FILE)).status).toBe(400);
    }
  });
});

it('is only for people who manage courses', async () => {
  const { checked } = await check(FILE);
  for (const roles of [[], ['manager'], ['auditor']] as const) {
    const caller = await w.actor([...roles], author.organisationId);
    expect((await send(CHECK, FILE, caller)).status).toBe(403);
    expect((await importAs(checked, FILE, caller)).status).toBe(403);
  }
  expect(await coursesOf()).toEqual([]);
});

it('logs one line for each import, with counts and ids and nothing that was typed', async () => {
  const { checked } = await check(FILE);
  const before = w.logLines().length;
  await made(importAs(checked, FILE));
  await made(importAs(checked, FILE));
  const lines = w.logLines().slice(before);
  const ids = (await coursesOf()).map(({ id }) => id);
  const about = lines.filter(({ msg }) => String(msg).startsWith('courses from a spreadsheet'));
  expect(about).toMatchObject([
    { outcome: 'made', courses: 2, lessons: 3, courseIds: expect.arrayContaining(ids) },
    { outcome: 'already_made', courses: 2 },
  ]);
  expect(JSON.stringify(lines)).not.toMatch(/Caf|Water|example\.org/);
});
