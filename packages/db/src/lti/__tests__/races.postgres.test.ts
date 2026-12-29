import { eq } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { seedLibraryItem } from '../../__tests__/library-seeds.js';
import { ltiPolicy, seedLtiTool } from '../../__tests__/lti-seeds.js';
import { toolItem } from '../../__tests__/module-seeds.js';
import { seedActor } from '../../__tests__/people.js';
import { MIGRATIONS_FOLDER, seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { createCourse } from '../../courses/authoring.js';
import { saveCourseModules } from '../../courses/modules/index.js';
import { setLibraryItemArchived } from '../../library/index.js';
import * as schema from '../../schema.js';
import { rotatePlatformKey, storeFirstPlatformKey } from '../platform-keys.js';
import {
  openChoice,
  startChoice,
  authenticateChoice,
  readChoice,
  finishChoice,
} from '../choices.js';
import { removeLtiTool } from '../tools.js';

const { courseItems, courses, ltiPlatformKeys } = schema;

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const AT_ONCE = 8;
const ROUNDS = 20;
const USED_ONCE = { courses: 1, libraryItems: 0 };
const NO_CONTENT = { published: false, kind: null, contentUrl: null, completionRule: null };

const newKey = () => {
  const kid = crypto.randomUUID();
  return { kid, publicJwk: { kty: 'RSA', kid }, sealedPrivateKey: `v1.test.${kid}` };
};

describe.skipIf(!url)('LTI at the same moment, on real Postgres', { timeout: 120_000 }, () => {
  // A database of its own: platform keys are the install's, and no other file may migrate it.
  const name = `lti_${crypto.randomUUID().replaceAll('-', '')}`;
  let admin: pg.Client;
  let pool: pg.Pool;
  let db: NodePgDatabase<typeof schema>;
  let seeds: TestDb;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query(`create database ${name}`);
    const own = new URL(url as string);
    own.pathname = `/${name}`;
    pool = new pg.Pool({ connectionString: own.toString(), max: 2 * AT_ONCE });
    db = drizzle(pool, { schema });
    seeds = db as unknown as TestDb;
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  });

  afterAll(async () => {
    await pool.end();
    // Closed connections take a moment to leave; forcing them out throws where nobody listens.
    const drop = () => admin.query(`drop database if exists ${name}`);
    await vi.waitFor(drop, { timeout: 10_000, interval: 100 });
    await admin.end();
  });

  it('two returns for one picker have just one winner', async () => {
    const organisationId = await seedOrganisation(seeds);
    const targetLinkUri = 'https://tool.example.test/launch';
    const { id: userId } = await seedActor(seeds, organisationId, 'it_admin');
    const { id: toolId } = await seedLtiTool(seeds, organisationId, { deepLinkUrl: targetLinkUri });
    const startHash = 'a'.repeat(64);
    const { launchId: id } = await openChoice(db, {
      organisationId,
      userId,
      toolId,
      startHash,
      targetLinkUri,
    });
    await startChoice(db, id, startHash, startHash);
    await authenticateChoice(db, id, startHash, targetLinkUri, () => true);
    const seen = await readChoice(db, id);
    if (!seen) {
      throw new Error('missing choice');
    }
    const send = () =>
      finishChoice(db, seen, { nonce: crypto.randomUUID(), outcome: 'empty' }, () => true);
    expect((await Promise.all([send(), send()])).filter(Boolean)).toHaveLength(1);
  });
  it('many first uses make one platform key, and many rotations each add one', async () => {
    const made = await Promise.all(
      Array.from({ length: AT_ONCE }, () => storeFirstPlatformKey(db, newKey())),
    );
    expect(new Set(made.map((key) => key.kid)).size).toBe(1);

    const actor = await seedActor(seeds, await seedOrganisation(seeds), 'it_admin');
    const rotated = await Promise.all(
      Array.from({ length: AT_ONCE }, () => rotatePlatformKey(db, actor, ltiPolicy, newKey())),
    );
    expect(rotated.every(Boolean)).toBe(true);
    expect(await db.select().from(ltiPlatformKeys)).toHaveLength(AT_ONCE + 1);
  });

  it('a tool removed while a course is made with it never ends up on the course', async () => {
    const org = await seedOrganisation(seeds);
    const actor = await seedActor(seeds, org, 'it_admin');
    for (let round = 0; round < ROUNDS; round += 1) {
      const tool = await seedLtiTool(seeds, org);
      const [removed, course] = await Promise.all([
        removeLtiTool(db, actor, ltiPolicy, tool.id),
        createCourse(db, unnamed(org), {
          title: 'Coached',
          description: null,
          content: {
            kind: 'lti',
            contentUrl: '',
            completionRule: 'tool_reports',
            ltiToolId: tool.id,
          },
        }),
      ]);
      expect([
        ['removed', false],
        [USED_ONCE, true],
      ]).toContainEqual([removed, course !== undefined]);
      const using = await db
        .select({ id: courses.id })
        .from(courses)
        .where(eq(courses.ltiToolId, tool.id));
      expect(using).toHaveLength(removed === 'removed' ? 0 : 1);
    }
  });

  it('a tool removed while a lesson is saved with it never ends up on the lesson', async () => {
    const org = await seedOrganisation(seeds);
    const actor = await seedActor(seeds, org, 'it_admin');
    for (let round = 0; round < ROUNDS; round += 1) {
      const tool = await seedLtiTool(seeds, org);
      const courseId = await seedCourse(seeds, org, NO_CONTENT);
      const { title, ltiToolId, ...content } = toolItem(tool.id);
      const items = [{ title, description: null, content: { ...content, ltiToolId } }];
      const [removed, saved] = await Promise.all([
        removeLtiTool(db, actor, ltiPolicy, tool.id),
        saveCourseModules(db, unnamed(org), {
          courseId,
          revision: 0,
          modules: [{ title: 'One', items }],
        }),
      ]);
      expect([
        ['removed', 'no_such_tool'],
        [USED_ONCE, 'saved'],
      ]).toContainEqual([removed, saved.status]);
      const using = await db.select().from(courseItems).where(eq(courseItems.ltiToolId, tool.id));
      expect(using).toHaveLength(removed === 'removed' ? 0 : 1);
    }
  });

  it('a library item is not offered again while its tool is being removed', async () => {
    const org = await seedOrganisation(seeds);
    const actor = await seedActor(seeds, org, 'it_admin');
    for (let round = 0; round < ROUNDS; round += 1) {
      const tool = await seedLtiTool(seeds, org);
      const id = await seedLibraryItem(seeds, org, {
        ...toolItem(tool.id),
        archivedAt: new Date(),
      });
      const [removed, item] = await Promise.all([
        removeLtiTool(db, actor, ltiPolicy, tool.id),
        setLibraryItemArchived(db, unnamed(org), id, false),
      ]);
      expect([
        ['removed', 'no_such_tool'],
        [{ courses: 0, libraryItems: 1 }, expect.objectContaining({ id, archivedAt: null })],
      ]).toContainEqual([removed, item]);
    }
  });
});
