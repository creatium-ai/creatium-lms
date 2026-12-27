import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import {
  scoreFor,
  seedToolLessons,
  startedLesson,
  type ToolLessons,
} from '../../__tests__/lti-lesson-seeds.js';
import { seedLtiLearner, startedLaunch } from '../../__tests__/lti-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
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
  await sends(learner, { activityProgress: 'InProgress', completed: false });
  expect(await toolsWithResults(t.db, org)).toEqual(new Set());
});

it('counts a result of a course that is the tool as a whole', async () => {
  const learner = await seedLtiLearner(t.db, org);
  const started = await startedLaunch(t.db, learner);
  await recordLtiScore(t.db, learner, scoreFor(started));
  expect(await toolsWithResults(t.db, org)).toEqual(new Set([learner.toolId]));
});

it('says nothing of the results of another company', async () => {
  const other = await seedOrganisation(t.db);
  await sends(await seedToolLessons(t.db, other));
  await seedToolLessons(t.db, org);
  expect(await toolsWithResults(t.db, org)).toEqual(new Set());
});
