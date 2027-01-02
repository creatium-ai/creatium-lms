import { and, eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { newPackage } from '../../__tests__/scorm-seeds.js';
import { addonStop } from '../../addons/index.js';
import { addScormLessons } from '../../courses/scorm/lessons.js';
import { launchItem } from '../../courses/items/launch.js';
import { findMyOutline } from '../../courses/items/outline.js';
import { sampleBook, seedPicture } from '../../__tests__/page-seeds.js';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import { applyAll, joinGroup } from '../../__tests__/enrolment-rules.js';
import { seedLibraryItem } from '../../__tests__/library-seeds.js';
import { seedLtiTool } from '../../__tests__/lti-seeds.js';
import { toolItem } from '../../__tests__/module-seeds.js';
import {
  openTestDb,
  reasonOf,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
  type TestDb,
} from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { cancelMoveIn, finishMoveIn, onlyAnEmptyCompanyGoes, startMoveIn } from '../arrive.js';
import { countMovedRows, type MovedCounts } from '../count.js';
import { readMovedPage } from '../read.js';
import { writeMovedPage } from '../write.js';
import { arrive, newLms, ROLE, SUBJECT, writeAll } from './arriving.js';
import { copyOf, everyTable, seedCompany, type Copy } from './copy.js';
import { addRules } from './rules-company.js';

const { auditEvents, courses, enrolments, organisations, roleAssignments, users } = schema;
const EMAIL = 'mover@example.test';
const FRAMED = { activity: 'coach', openIn: 'frame', mayRecord: true } as const;

let old: OpenTestDb;
let t: OpenTestDb;
let oak: string;
let mover: string;
let toolId: string;
let pausedTool: string;
let toolLesson: string;
let ltiParams: string;
const LISTED = 'quiz.example.test';
const HOOKS = 'hooks.example.test';
const NOTHING = { fields: [], roster: 'off' as const, events: [] };
const deepLinkUrl = 'https://tool.example.test/list';
let rules: Awaited<ReturnType<typeof addRules>>;
let moved: Awaited<ReturnType<typeof seedPackage>>;
async function seedPackage() {
  const who = await seedInModules(old.db, oak, []);
  const upload = newPackage(who.courseId);
  const lessons = ['A', 'B'].map((title) => ({
    title,
    settings: upload.settings,
    launchHref: upload.launchHref,
    lessonOrder: { identifier: title, ...(title === 'B' && { rule: { id: 'A' } }) },
  }));
  const added = await addScormLessons(
    old.db,
    { organisationId: oak, id: null, requestId: null },
    { ...upload, moduleId: who.module.id, groups: [{ title: null, lessons }] },
  );
  if (added.status !== 'added') {
    throw Error(added.status);
  }
  return { ...who, itemId: added.itemIds[1] };
}
let copy: Copy;
let counts: MovedCounts;
let adminId: string;

/** A lesson that opens a tool, its score column, and the same in the library. */
async function seedToolLesson(): Promise<void> {
  toolId = (await seedLtiTool(old.db, oak, { deepLinkUrl })).id;
  pausedTool = (await seedLtiTool(old.db, oak)).id;
  const about = { organisationId: oak, maker: 'A maker', asked: NOTHING };
  const paused = { toolId: pausedTool, domain: 'lab.example.test', pausedAt: new Date() };
  await old.db.insert(schema.ltiAddons).values([
    { ...about, toolId, domain: LISTED, hosts: [LISTED, HOOKS] },
    { ...about, ...paused, hosts: [LISTED] },
  ]);
  const { items } = await seedInModules(old.db, oak, [
    {
      ...{ ...toolItem(toolId), optional: true, hidden: true, opensAfterDays: 14 },
      opensWhen: { match: 'any', conditions: [{ module: crypto.randomUUID() }] },
    },
    {},
  ]);
  [toolLesson] = items;
  ltiParams = JSON.stringify({
    toolId,
    url: toolItem(toolId).contentUrl,
    custom: { activity: 'maps' },
  });
  await old.db
    .update(schema.courseItems)
    .set({ ltiParams })
    .where(eq(schema.courseItems.id, toolLesson));
  await old.db
    .insert(schema.ltiLineItems)
    .values({ organisationId: oak, toolId, itemId: toolLesson });
  const library = await seedLibraryItem(old.db, oak, toolItem(toolId));
  await old.db
    .update(schema.libraryItems)
    .set({ ltiParams })
    .where(eq(schema.libraryItems.id, library));
}

/** A lesson that each group does by itself. Its set is written after it. */
async function seedGroupLesson(): Promise<void> {
  const { courseId, items } = await seedInModules(old.db, oak, [{ title: 'In groups' }]);
  const [set] = await old.db
    .insert(schema.courseGroupSets)
    .values({ organisationId: oak, courseId, name: 'Classes' })
    .returning();
  await old.db
    .update(schema.courseItems)
    .set({ groupMode: 'apart', groupSetId: set.id })
    .where(eq(schema.courseItems.id, items[0]));
}

beforeAll(async () => {
  old = await openTestDb();
  await seedCompany(old.db);
  oak = await seedCompany(old.db);
  mover = await seedPerson(old.db, oak, {
    email: EMAIL,
    status: 'active',
    externalId: 'account-on-the-old-server',
  });
  const held = { organisationId: oak, userId: mover, role: ROLE, signedInAt: new Date() };
  await old.db.insert(roleAssignments).values(held);
  await seedInModules(old.db, oak, [{ title: 'First call', ...FRAMED }]);
  await seedLibraryItem(old.db, oak, { title: 'First call', ...FRAMED });
  await seedToolLesson();
  await seedGroupLesson();
  const pictureIds = [await seedPicture(old.db, oak)];
  await old.db
    .insert(schema.lessonPages)
    .values({ organisationId: oak, doc: sampleBook(pictureIds), pictureIds });
  rules = await addRules(old.db, oak);
  moved = await seedPackage();
  copy = await copyOf(old.db, oak);
  counts = await countMovedRows(old.db, oak);
});
afterAll(() => old.close());

beforeEach(async () => {
  t = await openTestDb();
  adminId = await newLms(t.db, EMAIL);
});
afterEach(() => t.close());

async function undone<T>(db: TestDb, work: (db: TestDb) => Promise<T>): Promise<T> {
  let result: T | undefined;
  await db
    .transaction(async (tx) => {
      result = await work(tx as unknown as TestDb);
      tx.rollback();
    })
    .catch(() => undefined);
  return result as T;
}

const finish = (changes = {}) =>
  finishMoveIn(t.db, { adminId, organisationId: oak, role: ROLE, counts, ...changes });

const companies = async () =>
  (await t.db.select({ id: organisations.id }).from(organisations)).map(({ id }) => id);

describe('writing a company into a new LMS', () => {
  it('checks package rules on the receiving server', async () => {
    await arrive(t.db, adminId, copy);
    await finish();
    const result = await findMyOutline(t.db, moved);
    expect(result).toMatchObject({
      status: 'found',
      outline: { modules: [{ items: [{}, { opensAfter: { title: 'A' } }] }] },
    });
    expect((await launchItem(t.db, moved)).status).toBe('opens_after');
  });
  // The database enrolls people by itself. This is what fails when it does so during a move.
  it('gives back exactly what was read: no second enrollment and no new due date', async () => {
    await arrive(t.db, adminId, copy);
    const written = await copyOf(t.db, oak);
    expect(JSON.stringify(written.lesson_pages)).toContain('chapters');
    for (const table of Object.keys(copy)) {
      expect(written[table], table).toEqual(copy[table]);
    }
    expect(await countMovedRows(t.db, oak)).toEqual(counts);
  });

  it.each(['course_items', 'library_items'])('keeps how a lesson of %s is shown', async (table) => {
    await arrive(t.db, adminId, copy);
    const written = (await copyOf(t.db, oak))[table];
    const shown = written.find(({ title }) => title === 'First call');
    expect(shown).toMatchObject({ activity: 'coach', open_in: 'frame' });
    expect(String(shown?.may_record)).toMatch(/^t/);
  });

  it('keeps which groups a lesson is for', async () => {
    await arrive(t.db, adminId, copy);
    const written = await copyOf(t.db, oak);
    const [set] = written.course_group_sets.filter(({ name }) => name === 'Classes');
    expect(written.course_items).toContainEqual(
      expect.objectContaining({ title: 'In groups', group_mode: 'apart', group_set_id: set.id }),
    );
  });

  it('refuses a lesson file that is kept in another place than its own', async () => {
    const [file] = copy.lesson_files;
    const place = `lesson-files/${oak}/`;
    expect(file.storage_key).toBe(`${place}${String(file.id)}`);
    // With this one the clean-up would remove every file of the company.
    const wrong = { ...copy, lesson_files: [{ ...file, storage_key: place }] };
    await expect(arrive(t.db, adminId, wrong)).rejects.toMatchObject({
      cause: { constraint: 'lesson_files_storage_key_own' },
    });
  });

  it('keeps the tool of a lesson and of the library, and the score column of the lesson', async () => {
    await arrive(t.db, adminId, copy);
    const written = await copyOf(t.db, oak);
    const withTool = { kind: 'lti', lti_tool_id: toolId, lti_params: ltiParams };
    expect(written.lti_tools).toContainEqual(
      expect.objectContaining({ id: toolId, deep_link_url: deepLinkUrl }),
    );
    expect(written.course_items).toContainEqual(
      expect.objectContaining({
        id: toolLesson,
        optional: expect.stringMatching(/^t/),
        hidden: expect.stringMatching(/^t/),
        opens_at: null,
        opens_after_days: '14',
        ...withTool,
      }),
    );
    expect(written.library_items).toContainEqual(expect.objectContaining(withTool));
    expect(written.lti_line_items).toContainEqual(
      expect.objectContaining({ item_id: toolLesson, course_id: null }),
    );
  });

  it('moves an add-on with its pause, and the list of the new server decides', async () => {
    await arrive(t.db, adminId, copy);
    const stops = (listed: string[]) =>
      Promise.all([toolId, pausedTool].map((id) => addonStop(t.db, id, listed)));
    expect(await stops([])).toEqual(['not_listed', 'not_listed']);
    // One host of the first is missing.
    expect(await stops([LISTED])).toEqual(['not_listed', 'paused']);
    expect(await stops([LISTED, HOOKS])).toEqual([undefined, 'paused']);
    expect(await t.db.select().from(schema.webhooks)).toEqual([]);
  });

  it('leaves behind when somebody last signed in on the old server', async () => {
    await arrive(t.db, adminId, copy);
    const held = await t.db.select().from(roleAssignments).where(eq(roleAssignments.userId, mover));
    expect(held).toMatchObject([{ role: ROLE, signedInAt: null }]);
  });

  it('makes the same of the rules from then on as the old LMS does', async () => {
    await arrive(t.db, adminId, copy);
    const here = await applyAll(t.db, oak);
    // Undone again: the other tests compare with the old LMS as it was.
    const there = await undone(old.db, (db) => applyAll(db, oak));
    expect(here).toEqual(there);
    expect(here).toMatchObject({ enrolled: 0 });
  });

  it('sends nobody an email about the courses they had', async () => {
    await arrive(t.db, adminId, copy, () =>
      t.db.insert(schema.courseEmailSettings).values({ organisationId: oak }),
    );
    expect(await t.db.select().from(enrolments)).not.toEqual([]);
    expect(await t.db.select().from(schema.mailQueue)).toEqual([]);
  });

  it('gives nobody a certificate again for what they finished before', async () => {
    const settings = copy.courses.map(({ id }) => ({
      course_id: id,
      organisation_id: oak,
      enabled: 'true',
      valid_for_months: null,
    }));
    const done = copy.enrolments.map((row) => ({ ...row, completed_at: '2026-12-08 09:00:00+00' }));
    await arrive(t.db, adminId, {
      ...copy,
      course_certificate_settings: settings,
      enrolments: done,
      course_certificates: [],
      course_renewals: [],
    });
    expect(done).not.toEqual([]);
    expect(await t.db.select().from(schema.courseCertificateSettings)).toHaveLength(
      settings.length,
    );
    expect(await t.db.select().from(schema.courseCertificates)).toEqual([]);
  });

  it('enrolls people by itself again afterwards', async () => {
    await arrive(t.db, adminId, copy);
    expect(await finish()).toEqual({ status: 'finished' });
    const userId = await seedPerson(t.db, oak, { status: 'active' });
    await joinGroup(t.db, { organisationId: oak, userId }, rules.group);
    const [added] = await t.db
      .select()
      .from(enrolments)
      .where(and(eq(enrolments.userId, userId), eq(enrolments.courseId, rules.forGroup)));
    expect(added).toMatchObject({ byHand: false, removedAt: null });
    const off = await t.db.execute(sql`select tgname from pg_trigger where tgenabled <> 'O'`);
    expect(off.rows).toEqual([]);
  });

  it('works out the tree of units again', async () => {
    await arrive(t.db, adminId, copy);
    const tree = (db: OpenTestDb['db']) =>
      db
        .select()
        .from(schema.orgUnitAncestors)
        .where(eq(schema.orgUnitAncestors.organisationId, oak))
        .orderBy(schema.orgUnitAncestors.descendantId, schema.orgUnitAncestors.depth);
    expect(await tree(t.db)).toEqual(await tree(old.db));
    expect((await tree(t.db)).some(({ depth }) => depth === 1)).toBe(true);
  });

  it('writes nothing of a page that fails, and leaves the automatic enrolling on', async () => {
    const [company] = copy.organisations;
    await startMoveIn(t.db, { adminId, company });
    const [first] = copy.users;
    const twice = t.db.transaction((tx) => writeMovedPage(tx, oak, 'users', [first, first]));
    await expect(twice).rejects.toThrow();
    expect((await readMovedPage(t.db, oak, 'users')).rows).toEqual([]);
    const off = await t.db.execute(sql`select tgname from pg_trigger where tgenabled <> 'O'`);
    expect(off.rows).toEqual([]);
  });

  it('writes a page once, however often it is sent', async () => {
    await arrive(t.db, adminId, copy);
    await writeAll(t.db, oak, copy);
    expect(await countMovedRows(t.db, oak)).toEqual(counts);
    expect(await copyOf(t.db, oak)).toEqual(copy);
  });

  it('refuses a page with rows of which only some are in', async () => {
    await startMoveIn(t.db, { adminId, company: copy.organisations[0] });
    const write = (rows: Copy[string]) =>
      t.db.transaction((tx) => writeMovedPage(tx, oak, 'users', rows));
    await write(copy.users.slice(0, 2));
    await expect(write(copy.users.slice(1, 3))).rejects.toThrow('Only some of these rows');
    expect((await readMovedPage(t.db, oak, 'users')).rows).toHaveLength(2);
  });

  it('refuses a row of another company, and a column that does not move', async () => {
    await startMoveIn(t.db, { adminId, company: copy.organisations[0] });
    const write = (row: Record<string, string | null>) =>
      reasonOf(t.db.transaction((tx) => writeMovedPage(tx, oak, 'users', [row])));
    const [person] = copy.users;
    expect(await write({ ...person, organisation_id: rules.group })).toContain('another company');
    expect(await write({ ...person, external_id: 'x' })).toContain('not rows of users');
  });

  it('writes nothing into a company people use', async () => {
    const [{ id }] = await t.db.select().from(organisations);
    const write = t.db.transaction((tx) => writeMovedPage(tx, id, 'users', copy.users));
    await expect(write).rejects.toThrow('arriving');
  });
});

describe('starting a move', () => {
  const start = () => startMoveIn(t.db, { adminId, company: copy.organisations[0] });

  it('refuses an LMS with a course, a second person or a second company in it', async () => {
    const [{ id }] = await t.db.select().from(organisations);
    const [course] = await t.db
      .insert(courses)
      .values({ organisationId: id, title: 'Mine' })
      .returning();
    expect(await start()).toBe('not_empty');
    await t.db.delete(courses).where(eq(courses.id, course.id));
    const second = await seedPerson(t.db, id);
    expect(await start()).toBe('not_empty');
    await t.db.delete(users).where(eq(users.id, second));
    const other = await seedOrganisation(t.db);
    expect(await start()).toBe('not_empty');
    await t.db.delete(organisations).where(eq(organisations.id, other));
    expect(await start()).toBe('started');
    expect(await start()).toBe('not_empty');
  });

  it('says so when a company here already uses the address', async () => {
    const [{ slug }] = await old.db.select().from(organisations).where(eq(organisations.id, oak));
    const address = slug ?? 'oak-school';
    const company = { ...copy.organisations[0], slug: address };
    await t.db.update(organisations).set({ slug: address });
    expect(await startMoveIn(t.db, { adminId, company })).toBe('address_taken');
    expect(await companies()).toHaveLength(1);
    await t.db.update(organisations).set({ slug: null });
    expect(await startMoveIn(t.db, { adminId, company })).toBe('started');
  });

  it('refuses an LMS with a key in it, as the key would be lost', async () => {
    const [{ id }] = await t.db.select().from(organisations);
    await t.db.insert(schema.connectorConnections).values({
      organisationId: id,
      provider: 'hubspot',
      sealedKey: 'sealed',
      sealedWith: 'k1',
    });
    expect(await start()).toBe('not_empty');
  });
});

describe('finishing a move', () => {
  it('makes the admin who they were, and leaves one open company', async () => {
    await arrive(t.db, adminId, copy);
    expect(await finish()).toEqual({ status: 'finished' });
    const all = await t.db.select().from(organisations);
    expect(all.map(({ id, closedAt }) => [id, closedAt])).toEqual([[oak, null]]);
    const signIns = await t.db
      .select({ id: users.id, externalId: users.externalId })
      .from(users)
      .where(sql`${users.externalId} is not null`);
    expect(signIns).toEqual([{ id: mover, externalId: SUBJECT }]);
    const others = await t.db.select().from(auditEvents);
    expect(others.every(({ organisationId }) => organisationId === oak)).toBe(true);
  });

  it('refuses while a row is missing, and says of which table', async () => {
    await startMoveIn(t.db, { adminId, company: copy.organisations[0] });
    await writeAll(t.db, oak, { ...copy, audit_events: copy.audit_events.slice(1) });
    expect(await finish()).toEqual({ status: 'incomplete', tables: ['audit_events'] });
    expect(await companies()).toHaveLength(2);
  });

  it('refuses an admin who was no admin on the old LMS', async () => {
    await arrive(t.db, adminId, copy);
    expect(await finish({ role: 'no_such_role' })).toEqual({ status: 'not_the_admin' });
    await t.db.update(users).set({ email: 'else@example.test' }).where(eq(users.id, adminId));
    expect(await finish()).toEqual({ status: 'not_the_admin' });
    expect(await companies()).toHaveLength(2);
  });

  it('refuses when something was put in the empty company meanwhile', async () => {
    await arrive(t.db, adminId, copy);
    const [admin] = await t.db.select().from(users).where(eq(users.id, adminId));
    await t.db.insert(courses).values({ organisationId: admin.organisationId, title: 'Mine' });
    expect(await finish()).toEqual({ status: 'not_empty' });
  });
});

describe('whether the files of the empty company may go before the other one opens', () => {
  const end = (changes = {}) => ({
    ...{ adminId, organisationId: oak, role: ROLE, counts, personId: mover },
    ...changes,
  });
  const mayGo = (changes?: object) => onlyAnEmptyCompanyGoes(t.db, end(changes));
  const ownCompany = async () => {
    const [admin] = await t.db.select().from(users).where(eq(users.id, adminId));
    return admin.organisationId;
  };

  it('is so when the company is about to open and nothing was added, and changes nothing', async () => {
    await arrive(t.db, adminId, copy);
    expect(await mayGo()).toBe(true);
    expect(await companies()).toHaveLength(2);
  });

  it('is not so once a person or a course is in the empty one', async () => {
    await arrive(t.db, adminId, copy);
    const organisationId = await ownCompany();
    const late = await seedPerson(t.db, organisationId);
    expect(await mayGo()).toBe(false);
    await t.db.delete(users).where(eq(users.id, late));
    expect(await mayGo()).toBe(true);
    await t.db.insert(courses).values({ organisationId, title: 'Mine' });
    expect(await mayGo()).toBe(false);
  });

  it('is not so when the company would not open', async () => {
    await arrive(t.db, adminId, copy);
    expect(await mayGo({ personId: undefined })).toBe(false);
    expect(await mayGo({ organisationId: await ownCompany() })).toBe(false);
    await t.db.update(organisations).set({ closedAt: null }).where(eq(organisations.id, oak));
    expect(await mayGo()).toBe(false);
  });

  it('is not so once the empty one is gone', async () => {
    await arrive(t.db, adminId, copy);
    expect(await finish({ personId: mover })).toEqual({ status: 'finished' });
    expect(await mayGo()).toBe(false);
  });
});

describe('canceling a move', () => {
  it('cannot be finished any more, and a finished one not again', async () => {
    await arrive(t.db, adminId, copy);
    await cancelMoveIn(t.db, adminId);
    expect(await finish()).toEqual({ status: 'not_arriving' });
    await arrive(t.db, adminId, copy);
    expect(await finish()).toEqual({ status: 'finished' });
    expect(await finish()).toEqual({ status: 'not_arriving' });
    expect(await cancelMoveIn(t.db, adminId)).toBe('nothing');
    expect(await companies()).toEqual([oak]);
  });

  it('takes away every row that arrived, so it can start again', async () => {
    const rowsOf = async () => {
      const counted: Record<string, number> = {};
      for (const table of await everyTable(t.db)) {
        const found = await t.db.execute<{ n: number }>(
          sql`select count(*)::int as n from ${sql.identifier(table)}`,
        );
        counted[table] = found.rows[0].n;
      }
      return counted;
    };
    const before = await rowsOf();
    await arrive(t.db, adminId, copy);
    expect(await cancelMoveIn(t.db, adminId)).toBe('canceled');
    expect(await rowsOf()).toEqual(before);
    expect(await cancelMoveIn(t.db, adminId)).toBe('nothing');
    await arrive(t.db, adminId, copy);
    expect(await finish()).toEqual({ status: 'finished' });
  });

  it('never touches a company that is open', async () => {
    const other = await seedOrganisation(t.db);
    expect(await cancelMoveIn(t.db, adminId)).toBe('nothing');
    expect(await companies()).toContain(other);
  });
});
