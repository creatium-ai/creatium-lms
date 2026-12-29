import { launchItem } from '../courses/items/launch.js';
import { openLtiLaunch, spendLtiStart } from '../lti/launches.js';
import { type ScoreRecord } from '../lti/scores.js';
import { seedInModules, type InModules } from './course-item-seeds.js';
import { digest, secret, seedLtiTool } from './lti-seeds.js';
import { toolItem } from './module-seeds.js';
import { type TestDb } from './test-db.js';

export interface ToolLessons extends InModules {
  toolId: string;
}

type Items = Parameters<typeof seedInModules>[2];

/** A person enrolled in a published course with two lessons that open the same new tool. */
export async function seedToolLessons(
  db: TestDb,
  organisationId: string,
  more: Items = [],
): Promise<ToolLessons> {
  const { id: toolId } = await seedLtiTool(db, organisationId);
  const items = [toolItem(toolId), toolItem(toolId), ...more];
  return { ...(await seedInModules(db, organisationId, items)), toolId };
}

/** Launches a lesson and opens and starts its LTI launch, as the browser would. */
export async function startedLesson(
  db: TestDb,
  learner: ToolLessons,
  itemId: string,
  beforeStart?: () => Promise<unknown>,
) {
  const launched = await launchItem(db, { ...learner, itemId });
  if (launched.status !== 'launched') {
    throw new Error(`the lesson did not launch: ${launched.status}`);
  }
  const start = secret();
  const bind = secret();
  const attemptId = launched.attempt.id;
  const opened = await openLtiLaunch(db, {
    ...learner,
    itemId,
    attemptId,
    startHash: digest(start),
  });
  await beforeStart?.();
  const started = await spendLtiStart(db, opened.launchId, digest(start), digest(bind));
  return { ...opened, attemptId, bind, targetLinkUri: started?.targetLinkUri };
}

/** A score a tool sends for what it was launched with: 7 of 10, and the work is done. */
export const scoreFor = (
  { lineItemId, subject }: { lineItemId: string; subject: string },
  overrides: Partial<ScoreRecord> = {},
): ScoreRecord => ({
  lineItemId,
  subject,
  scoreGiven: 7,
  scoreMaximum: 10,
  comment: null,
  timestamp: new Date().toISOString(),
  activityProgress: 'Completed',
  gradingProgress: 'FullyGraded',
  completed: true,
  ...overrides,
});
