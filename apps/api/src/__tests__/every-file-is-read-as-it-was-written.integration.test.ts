import {
  type CourseModules,
  ImportCheckResponse,
  ImportResponse,
  MAX_CATEGORY_LENGTH,
  SpreadsheetCheckResponse,
  SpreadsheetImportResponse,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type CourseWorld,
  filesIn,
  jsonIn,
  openCourseWorld,
} from '../course-file/__tests__/course-world.js';
import { sure } from './every-file/company.js';
import { kept, keptInOneForm, NAMES } from './every-file/names.js';
import { PROGRAMS } from './every-file/programs.js';
import { type Actor } from './world.js';

/*
 * Files with names that can trip over a comma, a quote or a letter, saved by each kind of program.
 * What is read is what was written, and the same file read again makes nobody and nothing twice.
 */

let w: CourseWorld;
beforeAll(async () => {
  w = await openCourseWorld();
}, 60_000);
afterAll(() => w.close());

/** An admin of a company of their own, so that no file meets what another one made. */
async function newAdmin(): Promise<Actor> {
  const [org] = await w.db.insert(schema.organisations).values({ name: 'Oak' }).returning();
  return w.actor(['admin'], org.id);
}

async function sent<T>(admin: Actor, path: string, file: Buffer): Promise<T> {
  const { status, text, body } = await admin.upload(path, file, 'text/csv', 'post');
  expect(status, text).toBe(200);
  return body as T;
}

const emailOf = (at: number): string => `person-${at}@example.test`;

async function peopleIn({ organisationId }: Actor) {
  const { users, orgUnitMembers, orgUnits } = schema;
  const units = new Map(
    (await w.db.select().from(orgUnits)).map(({ id, name }) => [id, name] as const),
  );
  const teams = new Map(
    (await w.db.select().from(orgUnitMembers)).map((row) => [row.userId, units.get(row.orgUnitId)]),
  );
  return (await w.db.select().from(users))
    .filter((one) => one.organisationId === organisationId && one.email.startsWith('person-'))
    .map(({ id, email, displayName }) => ({ email, name: displayName, team: teams.get(id) }))
    .sort((a, b) => a.email.localeCompare(b.email, 'en', { numeric: true }));
}

describe.each(Object.entries(PROGRAMS))('people in a file of %s', (_, save) => {
  let admin: Actor;
  let file: Buffer;
  const check = async (query = '') =>
    ImportCheckResponse.parse(await sent(admin, `/people/import/check${query}`, file)).counts;

  beforeAll(async () => {
    admin = await newAdmin();
    for (const [, name] of NAMES) {
      await sure(admin, 'post', '/org-units', { name, kind: 'team' });
    }
    file = save([
      ['name', 'email', 'team', 'role'],
      ...NAMES.map(([, name], at) => [name, emailOf(at), name, at % 2 ? 'Learner' : '']),
    ]);
  });

  it('are the people that were written, each once, however often it is read', async () => {
    const all = { new: 0, changed: 0, existing: 0, refused: 0 };
    expect(await check()).toEqual({ ...all, new: NAMES.length });
    const done = ImportResponse.parse(await sent(admin, '/people/import', file));
    expect(done).toMatchObject({ added: NAMES.length, skipped: 0 });
    const written = NAMES.map(([, name], at) => ({
      email: emailOf(at),
      name: kept(name),
      team: keptInOneForm(name),
    }));
    expect(await peopleIn(admin)).toEqual(written);

    expect(await check()).toEqual({ ...all, existing: NAMES.length });
    expect(await check('?updateExisting=true')).toEqual({ ...all, existing: NAMES.length });
    await sent(admin, '/people/import?updateExisting=true', file);
    expect(await peopleIn(admin)).toEqual(written);
  });
});

const URL = 'https://learn.example.test/one';
const categoryOf = (name: string): string => kept(name).slice(0, MAX_CATEGORY_LENGTH).trim();
const keptCategoryOf = (name: string): string => keptInOneForm(categoryOf(name));
const about = (name: string): string => `${kept(name)}\n\n\t${kept(name)}`;

describe.each(Object.entries(PROGRAMS))('courses in a file of %s', (_, save) => {
  it('are the courses that were written, and so are their own files read again', async () => {
    const admin = await newAdmin();
    const file = save([
      ['course', 'description', 'category', 'module', 'lesson', 'address'],
      ...NAMES.map(([, name]) => [name, about(name), categoryOf(name), name, name, URL]),
    ]);
    const checked = SpreadsheetCheckResponse.parse(
      await sent(admin, '/courses/spreadsheet/check', file),
    );
    expect(checked.faults).toEqual([]);
    const query = new URLSearchParams(checked.checked);
    const importOnce = async () =>
      SpreadsheetImportResponse.parse(await sent(admin, `/courses/spreadsheet?${query}`, file));
    expect(await importOnce()).toEqual({ outcome: 'made', courses: NAMES.length });
    expect(await importOnce()).toEqual({ outcome: 'already_made', courses: NAMES.length });

    const rows = (await w.db.select().from(schema.courses)).filter(
      ({ organisationId }) => organisationId === admin.organisationId,
    );
    const inFile = await Promise.all(
      NAMES.map(async ([kind, name]) => {
        const found = rows.filter(({ title }) => title === kept(name));
        expect(found, kind).toHaveLength(1);
        const { id, title, description, category } = found[0];
        const { modules } = await sure<CourseModules>(admin, 'get', `/courses/${id}/modules`);
        const [{ title: module, items }] = modules;
        return { title, description, category, module, lesson: items[0].title };
      }),
    );
    expect(inFile).toEqual(
      NAMES.map(([, name]) => ({
        title: kept(name),
        description: about(name),
        category: keptCategoryOf(name),
        module: kept(name),
        lesson: kept(name),
      })),
    );
  });
});

describe('a course as a file', () => {
  it.each(NAMES)('is the same course when it is brought in: %s', async (_, name) => {
    const admin = await newAdmin();
    const content = { kind: 'link', url: URL };
    const body = {
      ...{ title: name, description: about(name), objectives: [name.slice(0, 100)] },
      ...{ category: categoryOf(name), content },
    };
    const { id } = await sure(admin, 'post', '/courses', body);
    const zip = await w.download(admin, id);
    expect(jsonIn(await filesIn(zip))).toMatchObject({
      title: kept(name),
      description: about(name),
      category: keptCategoryOf(name),
    });
    const { course } = await w.bringIn(admin, zip);
    expect(course).toMatchObject({ title: kept(name), published: false });
    expect((await w.download(admin, course.id)).equals(zip)).toBe(true);
  });
});
