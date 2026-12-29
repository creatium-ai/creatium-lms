import { schema } from '@open-lms/db';
import { seedCourse, seedPerson } from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { ask, toolsOf } from './ask.js';

// People who still have a course and cannot open it: an assistant that is asked who is late must
// be able to tell them from the others.

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);
const ENDED = daysAgo(1);

let w: World;
let admin: Actor;
let courseId: string;
/** Late, and their access has ended. */
let cy: string;
/** Past the due date, and deactivated: that is nobody's delay any more. */
let dee: string;

async function pastDue(person: Parameters<typeof seedPerson>[2], endsAt: Date | null) {
  const userId = await seedPerson(w.db, w.org, person);
  const [createdAt, dueAt] = [daysAgo(9), daysAgo(3)];
  const row = { organisationId: w.org, userId, courseId, createdAt, dueAt, endsAt };
  await w.db.insert(schema.enrolments).values(row);
  return userId;
}

beforeAll(async () => {
  w = await openWorld({ mcp: true });
  admin = await w.actor(['admin']);
  courseId = await seedCourse(w.db, w.org, { title: 'Fire safety' });
  cy = await pastDue({ displayName: 'Cy', status: 'active' }, ENDED);
  const gone = { status: 'deactivated', deactivatedAt: daysAgo(1) } as const;
  dee = await pastDue({ displayName: 'Dee', ...gone }, null);
});
afterAll(() => w.close());

const read = async (name: string, args: Record<string, unknown> = {}) => {
  const { failed, text } = await ask(w.server, admin.token, name, args);
  expect(failed, text).toBe(false);
  return (JSON.parse(text) as { items: Record<string, unknown>[] }).items;
};
const learner = async (id: string) =>
  (await read('list_course_learners', { courseId })).find((item) => item.id === id);

describe('someone late whose access has ended', () => {
  const said = { overdue: true, removedAt: null, endsAt: ENDED.toISOString() };

  it('comes with the time it ended, in both lists', async () => {
    expect(await learner(cy)).toMatchObject({ ...said, status: 'active' });
    expect(await read('get_person_progress', { id: cy })).toMatchObject([said]);
  });

  it.each(['list_course_learners', 'get_person_progress'])('is explained by %s', async (name) => {
    const tools = await toolsOf(w.server, admin.token);
    const description = tools.find((tool) => tool.name === name)?.description;
    expect(description).toMatch(/endsAt .* can be overdue and no longer able to open the course/);
  });
});

it('marks someone deactivated, whom the counts of the course leave out', async () => {
  expect(await learner(dee)).toMatchObject({ status: 'deactivated', overdue: false, endsAt: null });
  expect(await read('list_course_progress')).toMatchObject([{ id: courseId, learners: 1 }]);
});
