import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { recordAudit, type AuditActor, type AuditEvent } from '../audit.js';
import { findCourse, setPublished, updateCourse } from '../courses/authoring.js';
import { createCourseOnce } from '../courses/create-try.js';
import { createPath, findPath } from '../learning-paths/paths.js';
import { addLibraryItem } from '../library/add.js';
import { findLibraryItem } from '../library/read.js';
import { createLtiTool } from '../lti/add-tool.js';
import { findLtiTool } from '../lti/tools.js';
import { type PeopleActor } from '../people/types.js';
import { courses, learningPaths, libraryItems, ltiTools } from '../schema.js';
import { ltiPolicy, TOOL_VALUES } from './lti-seeds.js';
import { PAGE_ITEM, seedPage } from './page-seeds.js';
import { seedActor } from './people.js';
import { openRealPostgres, type RealPostgres } from './real-postgres.js';
import { seedOrganisation, type TestDb } from './test-db.js';
import { partOf, whileChanging, type Change } from './while-changing.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

/** As `db`, with `then` done between its first transaction and whatever follows it. */
function afterItsFirstTransaction(db: TestDb, then: () => Promise<unknown>): TestDb {
  const wrapped = Object.create(db) as TestDb;
  let isDone = false;
  wrapped.transaction = async (...args) => {
    const result = await db.transaction(...args);
    if (!isDone) {
      isDone = true;
      await then();
    }
    return result;
  };
  return wrapped;
}

describe.skipIf(!url)('a try sent again while a colleague changes what it made', () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;
  let sender: PeopleActor;
  let colleague: PeopleActor;

  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'made_by_try');
    db = pg.db as unknown as TestDb;
    org = await seedOrganisation(db);
    sender = await seedActor(db, org, 'it_admin');
    colleague = await seedActor(db, org, 'it_admin');
  });
  afterAll(() => pg?.close());

  const record = (other: TestDb, event: AuditEvent, by: AuditActor = colleague) =>
    recordAudit(other as never, by, event);

  const addTool = (addKey: string, on = db) =>
    createLtiTool(on, sender, ltiPolicy, { ...TOOL_VALUES, addKey });
  async function aTool() {
    const addKey = randomUUID();
    const made = (await addTool(addKey)) as { id: string };
    return { addKey, id: made.id };
  }
  const renames =
    (id: string): Change =>
    async (other) => {
      await other.update(ltiTools).set({ name: 'Theirs' }).where(eq(ltiTools.id, id));
      const details = { changed: ['name' as const] };
      await record(other, { action: 'lti_tool.changed', targetId: id, details });
    };
  const removes =
    (id: string): Change =>
    async (other) => {
      await other
        .update(ltiTools)
        .set({ removedAt: sql`now()` })
        .where(eq(ltiTools.id, id));
      await record(other, { action: 'lti_tool.removed', targetId: id, details: {} });
    };
  const nameOf = async (id: string) => (await findLtiTool(db, org, id))?.name;

  it('leaves a tool as the colleague saved it, and answers that', async () => {
    const { addKey, id } = await aTool();

    const answer = await whileChanging(pg, renames(id), () => addTool(addKey));

    expect(answer).toMatchObject({ id, name: 'Theirs' });
    expect(await nameOf(id)).toBe('Theirs');
  });

  it('leaves a change that lands after the try found the tool there', async () => {
    const { addKey, id } = await aTool();
    const meanwhile = () => db.transaction((tx) => renames(id)(tx as unknown as TestDb));

    await addTool(addKey, afterItsFirstTransaction(db, meanwhile));

    expect(await nameOf(id)).toBe('Theirs');
  });

  it('answers that the tool was removed, when a colleague is removing it', async () => {
    const { addKey, id } = await aTool();

    expect(await whileChanging(pg, removes(id), () => addTool(addKey))).toBe('removed');
  });

  it('leaves a library item as the colleague saved it, and answers that', async () => {
    const item = {
      key: randomUUID(),
      title: 'Mine',
      description: null,
      content: {
        kind: 'link' as const,
        contentUrl: 'https://example.com/a',
        completionRule: 'on_confirm' as const,
      },
      thumbnailUrl: null,
    };
    const { id } = (await addLibraryItem(db, sender, item)) as { id: string };
    const theirs: Change = async (other) => {
      await other.update(libraryItems).set({ title: 'Theirs' }).where(eq(libraryItems.id, id));
      const details = { changed: ['title' as const] };
      await record(other, { action: 'library_item.updated', targetId: id, details });
    };

    const answer = await whileChanging(pg, theirs, () => addLibraryItem(db, sender, item));

    expect(answer).toMatchObject({ id, title: 'Theirs' });
    expect(await findLibraryItem(db, org, id)).toMatchObject({ title: 'Theirs' });
  });

  it('lets the editor holding the item lock its page while a retry waits', async () => {
    const { pageId } = await seedPage(db, org);
    const { title, ...page } = PAGE_ITEM;
    const item = {
      key: randomUUID(),
      title,
      description: null,
      thumbnailUrl: null,
      content: { ...page, pageId },
    };
    const { id } = (await addLibraryItem(db, sender, item)) as { id: string };
    const answer = await whileChanging(
      pg,
      (other) => other.execute(sql`select from library_items where id = ${id} for update`),
      () => addLibraryItem(db, sender, item),
      (other) =>
        other.execute(sql`select from lesson_pages where id = ${pageId} for no key update nowait`),
    );
    expect(answer).toMatchObject({ id, pageId });
  });

  it('writes nothing over a learning path the colleague is saving', async () => {
    const given = { key: randomUUID(), title: 'Mine' };
    const { id } = (await createPath(db, sender, given)) as { id: string };
    const theirs: Change = async (other) => {
      await other.update(learningPaths).set({ title: 'Theirs' }).where(eq(learningPaths.id, id));
      const details = { changed: ['title' as const] };
      await record(other, { action: 'learning_path.updated', targetId: id, details });
    };

    await whileChanging(pg, theirs, () => createPath(db, sender, given));

    expect(await findPath(db, org, id)).toMatchObject({ title: 'Theirs' });
  });

  const course = { title: 'Mine', description: null, content: null };
  const addCourse = (key: string) => createCourseOnce(db, sender, course, key);

  it('makes one course of two tries at the same moment', async () => {
    const key = randomUUID();

    const results = await Promise.all([addCourse(key), addCourse(key)]);

    const answers = results as { course: { id: string }; isNew: boolean }[];
    expect(answers[0].course.id).toBe(answers[1].course.id);
    expect(answers.map(({ isNew }) => isNew).sort()).toEqual([false, true]);
  });

  it('leaves a course as the colleague is saving it', async () => {
    const key = randomUUID();
    const { course: made } = (await addCourse(key)) as { course: { id: string } };
    const theirs: Change = (other) =>
      updateCourse(partOf(other), colleague, made.id, { title: 'Theirs' });

    const answer = await whileChanging(pg, theirs, () => addCourse(key));

    expect(answer).toMatchObject({ course: { title: 'Theirs' }, isNew: false });
    expect(await findCourse(db, org, made.id)).toMatchObject({ title: 'Theirs' });
  });

  it('waits for the publish of a course, and then writes nothing over it', async () => {
    const content = {
      kind: 'link' as const,
      contentUrl: 'https://example.com/old',
      completionRule: 'on_open' as const,
    };
    const send = () => createCourseOnce(db, sender, { ...course, content }, key);
    const key = randomUUID();
    const { course: made } = (await send()) as { course: { id: string } };
    const publishes: Change = async (other) => {
      await updateCourse(partOf(other), sender, made.id, { title: 'Renamed' });
      await setPublished(partOf(other), sender, made.id, true);
    };

    const answer = await whileChanging(pg, publishes, send);

    expect(answer).toMatchObject({ course: { title: 'Renamed', published: true }, isNew: false });
    expect(await findCourse(db, org, made.id)).toMatchObject({ title: 'Renamed', published: true });
  });

  /** Enough tries and rounds for two inserts to meet, which one of each does not. */
  const ROUNDS = 30;
  const AT_ONCE = 8;
  async function twiceAtOnce(
    send: (key: string) => Promise<unknown>,
    table: typeof courses | typeof libraryItems | typeof learningPaths | typeof ltiTools,
  ): Promise<void> {
    for (let round = 0; round < ROUNDS; round += 1) {
      const before = await db.$count(table);
      const key = randomUUID();
      const tries = Array.from({ length: AT_ONCE }, () => send(key));
      const answers = (await Promise.all(tries)) as { id: string }[];
      for (const answer of answers) {
        expect(answer.id).toMatch(/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/);
      }
      expect(new Set(answers.map(({ id }) => id)).size).toBe(1);
      expect(await db.$count(table)).toBe(before + 1);
    }
  }

  it.each([
    [
      'library item',
      (key: string) =>
        addLibraryItem(db, sender, {
          key,
          title: 'Mine',
          description: null,
          content: {
            kind: 'link',
            contentUrl: 'https://example.com/a',
            completionRule: 'on_confirm',
          },
          thumbnailUrl: null,
        }),
      libraryItems,
    ],
    [
      'learning path',
      (key: string) => createPath(db, sender, { key, title: 'Mine' }),
      learningPaths,
    ],
    ['tool', (key: string) => addTool(key), ltiTools],
    [
      'course',
      async (key: string) => ((await addCourse(key)) as { course: unknown }).course,
      courses,
    ],
  ])('makes one %s of many tries at the same moment', async (_name, send, table) => {
    await twiceAtOnce(send, table);
  });
});
