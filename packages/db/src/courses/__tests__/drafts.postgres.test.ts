import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, seedPage } from '../../__tests__/page-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation } from '../../__tests__/test-db.js';
import { savePage } from '../../lesson-pages/change.js';
import { findPage } from '../../lesson-pages/read.js';
import { auditEvents } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { findCourse, setPublished } from '../authoring.js';
import { detailsRevision } from '../details-revision.js';
import { saveDraftModules, updateDraft } from '../drafts.js';
import { findCourseModules } from '../modules/index.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null };
const NEW_PAGE = { doc: { type: 'doc' as const, content: [] }, pictureIds: [] };

// Without this, dropping the variable from CI would skip every test below and stay green.
it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('a draft that is published at that moment', { timeout: 60_000 }, () => {
  let pg: RealPostgres;
  let db: Database;
  let org: string;
  let course: Awaited<ReturnType<typeof draft>>;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'draft_changes');
    db = pg.db;
    org = await seedOrganisation(db);
  });
  afterAll(() => pg.close());
  beforeEach(async () => {
    course = await draft();
  });

  const actor = () => ({ id: null, organisationId: org, requestId: null });

  /** A course that isn't published, with a written page, and what someone just read of it. */
  async function draft() {
    const id = await seedCourse(db, org, { ...EMPTY, title: 'Fire safety' });
    const module = await seedModule(db, { organisationId: org, courseId: id }, 0, 'Basics');
    const { pageId } = await seedPage(db, org, 'Stay calm');
    await seedItem(db, module, 0, { ...PAGE_ITEM, pageId });
    const read = (await findCourse(db, org, id))!;
    const { revision } = (await findCourseModules(db, org, id))!;
    return { id, details: detailsRevision(read), revision, pageId };
  }

  /** Every way in which an assistant's change is written. */
  const CHANGES = {
    details: (on: Database) =>
      updateDraft(
        on,
        actor(),
        { id: course.id, detailsRevision: course.details },
        { title: 'New' },
      ),
    modules: (on: Database) =>
      saveDraftModules(on, actor(), {
        courseId: course.id,
        revision: course.revision,
        modules: [{ title: 'New', items: [] }],
      }),
    page: (on: Database) => savePage(on, org, { id: course.pageId, revision: 1 }, NEW_PAGE),
  };
  const KINDS = Object.keys(CHANGES) as (keyof typeof CHANGES)[];

  /** Until somebody stands in line for a row that is held. */
  async function untilOneWaits(): Promise<void> {
    const waiting = sql`select count(*)::int as count from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'`;
    await expect
      .poll(async () => (await db.execute<{ count: number }>(waiting)).rows[0].count)
      .toBeGreaterThan(0);
  }

  /** Does `first`, and `second` while that is not final yet. */
  async function inTurn<A, B>(first: (on: Database) => Promise<A>, second: () => Promise<B>) {
    const held = Promise.withResolvers<void>();
    const goOn = Promise.withResolvers<void>();
    const one = db.transaction(async (tx) => {
      const result = await first(tx as unknown as Database);
      held.resolve();
      await goOn.promise;
      return result;
    });
    await held.promise;
    const other = second();
    await untilOneWaits();
    goOn.resolve();
    return [await one, await other] as const;
  }

  const stateNow = async () => ({
    title: (await findCourse(db, org, course.id))?.title,
    modules: (await findCourseModules(db, org, course.id))?.modules.map(({ title }) => title),
    pageRevision: (await findPage(db, org, course.pageId))?.revision,
  });

  it.each(KINDS)('refuses a change that comes while it is published: %s', async (kind) => {
    const before = await stateNow();
    const [published, changed] = await inTurn(
      (on) => setPublished(on, actor(), course.id, true),
      () => CHANGES[kind](db),
    );
    expect(published).toMatchObject({ status: 'updated', course: { published: true } });
    expect(changed).toEqual({ status: kind === 'page' ? 'live' : 'published' });
    expect(await stateNow()).toEqual(before);
    const records = await db
      .select({ action: auditEvents.action })
      .from(auditEvents)
      .where(eq(auditEvents.targetId, course.id));
    expect(records).toEqual([{ action: 'course.published' }]);
  });

  it.each(['details', 'page'] as const)(
    'is published with a change that came first, never without it: %s',
    async (kind) => {
      const [changed, published] = await inTurn(
        (on): Promise<{ status: string }> => CHANGES[kind](on),
        () => setPublished(db, actor(), course.id, true),
      );
      expect(changed.status).toBe(kind === 'page' ? 'saved' : 'updated');
      expect(published).toMatchObject({ status: 'updated', course: { published: true } });
      expect(await stateNow()).toMatchObject(
        kind === 'page' ? { pageRevision: 2 } : { title: 'New' },
      );
    },
  );
});
