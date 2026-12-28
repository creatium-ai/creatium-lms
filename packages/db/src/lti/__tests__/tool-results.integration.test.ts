import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import {
  scoreFor,
  seedToolLessons,
  startedLesson,
  type ToolLessons,
} from '../../__tests__/lti-lesson-seeds.js';
import { seedLtiLearner, seedLtiTool, startedLaunch } from '../../__tests__/lti-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { courseItems } from '../../schema.js';
import { recordLtiScore, type ScoreRecord } from '../scores.js';
import { toolsWithResults } from '../tool-results.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

const GOING_ON: Partial<ScoreRecord> = { activityProgress: 'InProgress', completed: false };
/** Newer than anything sent before it. */
const later = (seconds = 60) => new Date(Date.now() + seconds * 1000).toISOString();

async function sends(learner: ToolLessons, overrides?: Partial<ScoreRecord>): Promise<void> {
  const started = await startedLesson(t.db, learner, learner.items[0]);
  expect(await recordLtiScore(t.db, learner, scoreFor(started, overrides))).toBe('recorded');
}

it('names the tools that sent a finished result, once each', async () => {
  const learner = await seedToolLessons(t.db, org);
  await seedToolLessons(t.db, org);
  expect(await toolsWithResults(t.db, org)).toEqual(new Set());
  await sends(learner);
  expect(await toolsWithResults(t.db, org)).toEqual(new Set([learner.toolId]));
});

it('does not take work that is still going on for a result', async () => {
  const learner = await seedToolLessons(t.db, org);
  await sends(learner, GOING_ON);
  expect(await toolsWithResults(t.db, org)).toEqual(new Set());
});

it('counts a result of a course that is the tool as a whole', async () => {
  const learner = await seedLtiLearner(t.db, org);
  const started = await startedLaunch(t.db, learner);
  await recordLtiScore(t.db, learner, scoreFor(started));
  expect(await toolsWithResults(t.db, org)).toEqual(new Set([learner.toolId]));
});

it('still counts a result when the only one who finished opened the tool again', async () => {
  const learner = await seedToolLessons(t.db, org);
  await sends(learner);
  await sends(learner, { ...GOING_ON, timestamp: later() });
  expect(await toolsWithResults(t.db, org)).toEqual(new Set([learner.toolId]));
});

it('still counts it where the whole course is the tool', async () => {
  const learner = await seedLtiLearner(t.db, org);
  const started = await startedLaunch(t.db, learner);
  await recordLtiScore(t.db, learner, scoreFor(started));
  await recordLtiScore(t.db, learner, scoreFor(started, { ...GOING_ON, timestamp: later() }));
  expect(await toolsWithResults(t.db, org)).toEqual(new Set([learner.toolId]));
});

/** The lesson opens another tool from now on. */
async function opensNow(itemId: string, toolId: string): Promise<void> {
  await t.db.update(courseItems).set({ ltiToolId: toolId }).where(eq(courseItems.id, itemId));
}

it('does not take what one tool finished for a result of the tool that came after it', async () => {
  const learner = await seedToolLessons(t.db, org);
  const { id: second } = await seedLtiTool(t.db, org);
  await sends(learner);
  await opensNow(learner.items[0], second);
  await sends({ ...learner, toolId: second }, { ...GOING_ON, timestamp: later() });
  expect(await toolsWithResults(t.db, org)).toEqual(new Set([learner.toolId]));
});

it('does not take it for a result of the tool that was there before it', async () => {
  const learner = await seedToolLessons(t.db, org);
  const { id: second } = await seedLtiTool(t.db, org);
  await sends(learner, GOING_ON);
  await opensNow(learner.items[0], second);
  await sends({ ...learner, toolId: second });
  expect(await toolsWithResults(t.db, org)).toEqual(new Set([second]));
});

it('does not take it for a result of a tool that the lesson went back to', async () => {
  const learner = await seedToolLessons(t.db, org);
  const { id: second } = await seedLtiTool(t.db, org);
  await sends(learner, GOING_ON);
  await opensNow(learner.items[0], second);
  await sends({ ...learner, toolId: second });
  await opensNow(learner.items[0], learner.toolId);
  await sends(learner, { ...GOING_ON, timestamp: later() });
  expect(await toolsWithResults(t.db, org)).toEqual(new Set([second]));
});

it('says nothing of the results of another company', async () => {
  const other = await seedOrganisation(t.db);
  await sends(await seedToolLessons(t.db, other));
  await seedToolLessons(t.db, org);
  expect(await toolsWithResults(t.db, org)).toEqual(new Set());
});
