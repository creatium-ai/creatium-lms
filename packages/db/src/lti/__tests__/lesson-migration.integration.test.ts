import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import {
  digest,
  secret,
  seedLtiLearner,
  startedLaunch,
  TOOL_VALUES,
  type LtiLearner,
} from '../../__tests__/lti-seeds.js';
import { toolItem } from '../../__tests__/module-seeds.js';
import {
  migrationsUpTo,
  removeMigrationFolders,
  seedLegacyPerson,
} from '../../__tests__/migrations-up-to.js';
import { MIGRATIONS_FOLDER, openTestDb, type OpenTestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { rowsIn } from '../launches.js';
import { recordLtiScore } from '../scores.js';
import { oldApi } from './old-api.js';

interface JournalEntry {
  tag: string;
  when: number;
}

const journal = JSON.parse(
  readFileSync(join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf8'),
) as { entries: JournalEntry[] };
// Found by its name, so a new number for this migration needs no change here.
const mine = journal.entries.findIndex((entry) => entry.tag.endsWith('_tool_lessons'));
const earlier = journal.entries.slice(0, Math.max(mine, 0));

const REDIRECT = TOOL_VALUES.redirectUris[0];
const ADDRESS = 'https://tool.example.test/launch?activity=1';

let t: OpenTestDb;

const upgrade = () => migrate(t.db, { migrationsFolder: MIGRATIONS_FOLDER });

async function oneId(query: ReturnType<typeof sql>): Promise<string> {
  const [row] = await rowsIn<{ id: string }>(t.db, query);
  return row.id;
}

/** A person who has started a course that is a tool as a whole, in a database of the old shape. */
async function oldLearner(): Promise<LtiLearner & { attemptId: string }> {
  const organisationId = await oneId(
    sql`insert into organisations (name) values ('o') returning id`,
  );
  const userId = await seedLegacyPerson(t.db, organisationId);
  await t.db.execute(sql`update users set status = 'active' where id = ${userId}`);
  const toolId = await oneId(sql`insert into lti_tools
    (organisation_id, name, login_url, redirect_uris, jwks_url, target_link_uri)
    values (${organisationId}, 'Coach', ${TOOL_VALUES.loginUrl}, array[${REDIRECT}],
      ${TOOL_VALUES.jwksUrl}, ${TOOL_VALUES.targetLinkUri}) returning id`);
  const courseId = await oneId(sql`insert into courses
    (organisation_id, title, published, kind, content_url, completion_rule, lti_tool_id)
    values (${organisationId}, 'A tool', true, 'lti', ${ADDRESS}, 'tool_reports', ${toolId})
    returning id`);
  const enrolmentId = await oneId(sql`insert into enrolments (organisation_id, user_id, course_id)
    values (${organisationId}, ${userId}, ${courseId}) returning id`);
  const attemptId = await oneId(sql`insert into attempts (organisation_id, enrolment_id)
    values (${organisationId}, ${enrolmentId}) returning id`);
  return { organisationId, userId, toolId, courseId, enrolmentId, attemptId };
}

const oldLaunch = (learner: LtiLearner & { attemptId: string }) =>
  oldApi.openLaunch(t.db, { ...learner, startHash: digest(secret()) });

/** Every row the migration comes near, as the old columns have it. */
async function oldRows() {
  const of = (query: ReturnType<typeof sql>) => rowsIn(t.db, query);
  return {
    courses: await of(sql`select id, kind, content_url, lti_tool_id, has_modules, modules_revision,
      updated_at from courses order by id`),
    items: await of(sql`select id, course_id, module_id, kind, title, content_url, completion_rule,
      removed_at, updated_at from course_items order by id`),
    library: await of(sql`select id, kind, title, content_url from library_items order by id`),
    launches: await of(sql`select id, tool_id, course_id, user_id, attempt_id, expires_at
      from lti_launches order by id`),
    lineItems: await of(sql`select id, tool_id, course_id, score_maximum, created_at
      from lti_line_items order by id`),
    results: await of(sql`select * from lti_results order by line_item_id, user_id`),
    attempts: await of(sql`select id, organisation_id, enrolment_id, item_id, number, started_at,
      last_activity_at, completed_at, progress, time_spent_seconds, state
      from attempts order by id`),
  };
}

beforeEach(async () => {
  t = await openTestDb(migrationsUpTo(earlier[earlier.length - 1]?.tag ?? ''));
});

afterEach(async () => {
  await t.close();
});

afterAll(removeMigrationFolders);

describe('the migration for a tool as a lesson', () => {
  // The migrator skips a migration whose journal time is not after the last one applied.
  it('is dated after every migration before it, so an upgrade does not skip it', () => {
    expect(mine).toBeGreaterThan(0);
    const latestBefore = Math.max(...earlier.map((entry) => entry.when));
    expect(journal.entries[mine].when).toBeGreaterThan(latestBefore);
  });

  it('keeps every course, lesson, launch, score column and score as it was', async () => {
    const learner = await oldLearner();
    const { organisationId, courseId, userId, attemptId } = learner;
    const { lineItemId } = await oldLaunch(learner);
    await t.db.execute(sql`insert into lti_results (line_item_id, user_id, organisation_id,
        attempt_id, score_given, score_maximum, activity_progress, grading_progress, scored_at)
      values (${lineItemId}, ${userId}, ${organisationId}, ${attemptId}, 7, 10, 'InProgress',
        'FullyGraded', now())`);
    const moduleId = await oneId(sql`insert into course_modules
      (organisation_id, course_id, title, position)
      values (${organisationId}, ${courseId}, 'M', 0) returning id`);
    await t.db.execute(sql`insert into course_items
      (organisation_id, course_id, module_id, kind, title, position, content_url, completion_rule)
      values (${organisationId}, ${courseId}, ${moduleId}, 'link', 'Read', 0,
        'https://example.test/', 'on_confirm')`);
    await t.db.execute(sql`insert into library_items
      (organisation_id, kind, title, content_url, completion_rule)
      values (${organisationId}, 'link', 'Read', 'https://example.test/', 'on_confirm')`);
    const before = await oldRows();
    expect(before.results).toHaveLength(1);

    await upgrade();

    expect(await oldRows()).toEqual(before);
  });

  it('launches a course from before with the same score column, which takes its scores', async () => {
    const learner = await oldLearner();
    const { organisationId, toolId, enrolmentId } = learner;
    const old = await oldLaunch(learner);

    await upgrade();

    const launch = await startedLaunch(t.db, learner);
    expect(launch.lineItemId).toBe(old.lineItemId);
    expect(launch.attemptId).toBe(learner.attemptId);
    const score = {
      lineItemId: old.lineItemId,
      subject: launch.subject,
      scoreGiven: 9,
      scoreMaximum: 10,
      comment: null,
      timestamp: new Date().toISOString(),
      activityProgress: 'Completed',
      gradingProgress: 'FullyGraded',
      completed: true,
    };
    expect(await recordLtiScore(t.db, { toolId, organisationId }, score)).toBe('recorded');
    const { enrolments } = schema;
    const [done] = await t.db.select().from(enrolments).where(eq(enrolments.id, enrolmentId));
    expect(done.completedAt).toBeInstanceOf(Date);
  });
});

describe('an API from before, beside the new one', () => {
  beforeEach(upgrade);

  const newOrganisation = () =>
    oneId(sql`insert into organisations (name) values ('n') returning id`);

  it('still launches a course that is a tool as a whole, and knows its score column', async () => {
    const learner = await seedLtiLearner(t.db, await newOrganisation());
    const { attemptId } = await startedLaunch(t.db, learner);
    const start = digest(secret());
    const bind = digest(secret());
    const launch = { ...learner, attemptId, startHash: start };

    const { launchId, lineItemId } = await oldApi.openLaunch(t.db, launch);

    expect(await oldApi.spendStart(t.db, launchId, start, bind)).toEqual([
      { targetLinkUri: ADDRESS },
    ]);
    const { courseId, organisationId, toolId } = learner;
    expect(await oldApi.spendAuth(t.db, launchId, bind, REDIRECT)).toEqual([
      { courseId, lineItemId },
    ]);
    expect(await oldApi.lineItemsOf(t.db, organisationId, toolId)).toEqual([
      { id: lineItemId, courseId },
    ]);
  });

  /** What the new API keeps when it opens a lesson: the launch names its course and its lesson. */
  async function lessonLaunch() {
    const organisationId = await newOrganisation();
    const { toolId } = await seedLtiLearner(t.db, organisationId);
    const made = await seedInModules(t.db, organisationId, [toolItem(toolId)]);
    const { userId, courseId, id: enrolmentId } = made;
    const [itemId] = made.items;
    const ids = { organisationId, toolId };
    const [, attempt] = await t.db
      .insert(schema.attempts)
      .values([
        { organisationId, enrolmentId },
        { organisationId, enrolmentId, itemId, number: 2 },
      ])
      .returning();
    const start = digest(secret());
    const [launch] = await t.db
      .insert(schema.ltiLaunches)
      .values({
        ...ids,
        userId,
        courseId,
        itemId,
        attemptId: attempt.id,
        startHash: start,
        expiresAt: new Date(Date.now() + 60_000),
      })
      .returning();
    await t.db.insert(schema.ltiSubjects).values({ ...ids, userId });
    await t.db.insert(schema.ltiLineItems).values({ ...ids, itemId });
    return { ...ids, launchId: launch.id, start };
  }

  it('says that the launch of a lesson has ended, and signs nobody in to the tool', async () => {
    const { launchId, start } = await lessonLaunch();
    const bind = digest(secret());

    expect(await oldApi.spendStart(t.db, launchId, start, bind)).toEqual([{ targetLinkUri: null }]);
    expect(await oldApi.spendAuth(t.db, launchId, bind, REDIRECT)).toEqual([]);
  });

  it('finds no score column of a lesson, and makes none for the whole course', async () => {
    const { launchId, start, organisationId, toolId } = await lessonLaunch();
    await oldApi.spendStart(t.db, launchId, start, digest(secret()));

    expect(await oldApi.lineItemsOf(t.db, organisationId, toolId)).toEqual([]);
    const { ltiLineItems } = schema;
    const kept = await t.db.select().from(ltiLineItems).where(eq(ltiLineItems.toolId, toolId));
    expect(kept).toEqual([expect.objectContaining({ courseId: null })]);
  });
});
