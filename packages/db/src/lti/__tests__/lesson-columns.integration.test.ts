import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedLibraryItem } from '../../__tests__/library-seeds.js';
import { digest, secret, seedLtiLearner, seedLtiTool } from '../../__tests__/lti-seeds.js';
import {
  LINK_ITEM,
  seedItem,
  seedModule,
  toolItem,
  type SeededModule,
} from '../../__tests__/module-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  SQLSTATE,
  sqlStateOf,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';

const { attempts, courses, ltiLaunches, ltiLineItems, organisations } = schema;

const UNIQUE = '23505';

let t: OpenTestDb;
let org: string;
let tool: string;
let theirTool: string;
let module: SeededModule;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  tool = (await seedLtiTool(t.db, org)).id;
  theirTool = (await seedLtiTool(t.db, await seedOrganisation(t.db))).id;
});

afterAll(async () => {
  await t.close();
});

async function aModule(organisationId = org): Promise<SeededModule> {
  const content = { published: false, kind: null, contentUrl: null, completionRule: null };
  const courseId = await seedCourse(t.db, organisationId, content);
  return seedModule(t.db, { organisationId, courseId });
}

beforeEach(async () => {
  module = await aModule();
});

describe.each([
  ['a lesson', (values: object) => seedItem(t.db, module, 0, values)],
  ['a library item', (values: object) => seedLibraryItem(t.db, org, values)],
])('%s that opens an outside tool', (_, add) => {
  it('is stored with its tool and the address to open', async () => {
    expect(await sqlStateOf(add(toolItem(tool)))).toBeUndefined();
  });

  it.each([
    ['no tool', () => ({ ...toolItem(tool), ltiToolId: null })],
    ['no address', () => ({ ...toolItem(tool), contentUrl: null })],
    ['a rule of another kind', () => ({ ...toolItem(tool), completionRule: 'on_confirm' })],
    ['a length', () => ({ ...toolItem(tool), durationSeconds: 60 })],
    ['a watched share', () => ({ ...toolItem(tool), completionPercent: 90 })],
    ['a tool on a web page', () => ({ ...LINK_ITEM, ltiToolId: tool })],
  ])('is refused with %s', async (_what, values) => {
    expect(await sqlStateOf(add(values()))).toBe(SQLSTATE.check);
  });

  it('cannot name a tool of another organisation', async () => {
    expect(await sqlStateOf(add(toolItem(theirTool)))).toBe(SQLSTATE.foreignKey);
  });
});

describe('a score column', () => {
  const add = (values: Partial<typeof ltiLineItems.$inferInsert>) =>
    t.db.insert(ltiLineItems).values({ organisationId: org, toolId: tool, ...values });

  it('is one for each lesson, also when two lessons have the same tool', async () => {
    const first = await seedItem(t.db, module, 0, toolItem(tool));
    const second = await seedItem(t.db, module, 1, toolItem(tool));
    await add({ itemId: first });
    await add({ itemId: second });
    expect(await sqlStateOf(add({ itemId: first }))).toBe(UNIQUE);
  });

  it('stays one for each course that is a tool as a whole', async () => {
    const { courseId, toolId } = await seedLtiLearner(t.db, org);
    await add({ toolId, courseId });
    expect(await sqlStateOf(add({ toolId, courseId }))).toBe(UNIQUE);
  });

  it('is of a course or of a lesson, never of both or of neither', async () => {
    const itemId = await seedItem(t.db, module, 0, toolItem(tool));
    expect(await sqlStateOf(add({ itemId, courseId: module.courseId }))).toBe(SQLSTATE.check);
    expect(await sqlStateOf(add({}))).toBe(SQLSTATE.check);
  });

  it('cannot be of a lesson of another organisation', async () => {
    const theirs = await aModule(await seedOrganisation(t.db));
    const itemId = await seedItem(t.db, theirs, 0, LINK_ITEM);
    expect(await sqlStateOf(add({ itemId }))).toBe(SQLSTATE.foreignKey);
  });

  it('goes with its course', async () => {
    const itemId = await seedItem(t.db, module, 0, toolItem(tool));
    await add({ itemId });
    await t.db.delete(courses).where(eq(courses.id, module.courseId));
    const left = await t.db.select().from(ltiLineItems).where(eq(ltiLineItems.itemId, itemId));
    expect(left).toEqual([]);
  });
});

describe('a launch', () => {
  async function add(organisationId: string, lessonOf: SeededModule) {
    const { toolId, userId, courseId, enrolmentId } = await seedLtiLearner(t.db, organisationId);
    const [attempt] = await t.db
      .insert(attempts)
      .values({ organisationId, enrolmentId })
      .returning();
    const itemId = await seedItem(t.db, lessonOf, 0, LINK_ITEM);
    return t.db.insert(ltiLaunches).values({
      organisationId,
      toolId,
      userId,
      courseId,
      itemId,
      attemptId: attempt.id,
      startHash: digest(secret()),
      expiresAt: new Date(Date.now() + 60_000),
    });
  }

  it('names its lesson, which is of the same organisation', async () => {
    expect(await sqlStateOf(add(org, module))).toBeUndefined();
    const theirs = await aModule(await seedOrganisation(t.db));
    expect(await sqlStateOf(add(org, theirs))).toBe(SQLSTATE.foreignKey);
  });

  it('goes with its organisation', async () => {
    const other = await seedOrganisation(t.db);
    await add(other, await aModule(other));
    await t.db.delete(organisations).where(eq(organisations.id, other));
    const left = await t.db.select().from(ltiLaunches).where(eq(ltiLaunches.organisationId, other));
    expect(left).toEqual([]);
  });
});
