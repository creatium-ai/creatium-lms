import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { launchedLearner, openToolWorld, type ToolWorld } from './launched-learner.js';

let w: ToolWorld;

beforeAll(async () => {
  w = await openToolWorld();
});
afterAll(() => w.close());

const LONGEST_COMMENT = 4000;

/** Sends a score with a comment, and gives the comment that is kept. */
async function kept(comment: string): Promise<string | null> {
  const { clientId, lineItem, subject, attemptId } = await launchedLearner(w);
  const res = await w.tool.askToken(await w.tool.assertion(clientId));
  const { access_token: token } = res.body as { access_token: string };
  const score = {
    ...{ userId: subject, scoreGiven: 8, scoreMaximum: 10, comment },
    ...{ activityProgress: 'Completed', gradingProgress: 'FullyGraded' },
    timestamp: new Date().toISOString(),
  };
  expect((await w.tool.postScore(token, lineItem, score)).status).toBe(204);
  const { ltiResults } = schema;
  const [row] = await w.db.select().from(ltiResults).where(eq(ltiResults.attemptId, attemptId));
  expect(row.scoreGiven).toBe(8);
  return row.comment;
}

it('keeps a score with half a character in its comment, with a mark in its place', async () => {
  expect(await kept('bad \ud83d end')).toBe('bad \ufffd end');
});

it('cuts a long comment between two characters', async () => {
  const text = 'a'.repeat(LONGEST_COMMENT - 1);
  expect(await kept(`${text}🧗`)).toBe(text);
});
