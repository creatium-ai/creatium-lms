import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CourseProgress } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { lti } from '@open-lms/standards';
import { formOf, ltiOptions, testTool, TOOL, type TestTool } from '../../__tests__/lti-tool.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

// Everything here goes through the API, as the admin area, a learner and the two tools use it.
let world: World;
let tool: TestTool;
let admin: Actor;

interface Registered {
  id: string;
  clientId: string;
}
interface Opened {
  clientId: string;
  subject: string;
  lineItem: string;
}

beforeAll(async () => {
  tool = await testTool(() => world.server);
  world = await openWorld({ lti: ltiOptions({ fetch: tool.fetch }) });
  admin = await world.actor(['it_admin']);
});

afterAll(async () => {
  await world.close();
});

async function register(): Promise<Registered> {
  const res = await admin.call('post', '/admin/lti/tools', tool.registration());
  const { id, platform } = res.body as { id: string; platform: { clientId: string } };
  return { id, clientId: platform.clientId };
}

const changeTool = (courseId: string, toolId: string, url?: string) =>
  admin.call('patch', `/courses/${courseId}`, { content: { kind: 'lti', toolId, url } });

/** A published course that opens the first of two tools, with one learner enrolled. */
async function courseWithLearner() {
  const [first, second] = [await register(), await register()];
  const made = await admin.call('post', '/courses', {
    title: 'Practice',
    content: { kind: 'lti', toolId: first.id },
  });
  const courseId = (made.body as { id: string }).id;
  const published = await admin.call('post', `/courses/${courseId}/publish`);
  expect(published.status).toBe(200);
  const learner = await world.actor();
  await world.db
    .insert(schema.enrolments)
    .values({ organisationId: world.org, userId: learner.id, courseId });
  return { courseId, learner, first, second };
}

/** The learner opens the course, and the tool it leads to learns who they are. */
async function open(learner: Actor, courseId: string, { clientId }: Registered): Promise<Opened> {
  const launch = await learner.call('post', `/me/courses/${courseId}/launch`);
  const login = await tool.start(
    (launch.body as { lti: { launchId: string; startKey: string } }).lti,
  );
  const { nonce, sent } = tool.authenticate(login);
  const claims = await tool.verifyIdToken(
    formOf((await sent).text).fields.id_token,
    clientId,
    nonce,
  );
  const { lineitem } = claims[lti.CLAIMS.ags] as { lineitem: string };
  return { clientId, subject: claims.sub as string, lineItem: lineitem };
}

async function send({ clientId, subject, lineItem }: Opened, given: number, done = true) {
  const { body } = await tool.askToken(await tool.assertion(clientId));
  const res = await tool.postScore((body as { access_token: string }).access_token, lineItem, {
    userId: subject,
    scoreGiven: given,
    scoreMaximum: 10,
    activityProgress: done ? 'Completed' : 'InProgress',
    gradingProgress: 'FullyGraded',
    timestamp: new Date().toISOString(),
  });
  return res.status;
}

/** What the progress report says of the only learner: the share scored, and whether they are done. */
async function reported(courseId: string) {
  const res = await admin.call('get', `/progress/courses/${courseId}/learners`);
  const [item] = CourseProgress.parse(res.body).items;
  return { scores: item.scores.map(({ scaled }) => scaled), done: item.completedAt !== null };
}

describe('another tool for a course people have started', () => {
  it('is taken, and who completed the course stays completed, without the old score', async () => {
    const { courseId, learner, first, second } = await courseWithLearner();
    expect(await send(await open(learner, courseId, first), 8)).toBe(204);
    expect(await reported(courseId)).toEqual({ scores: [0.8], done: true });

    const changed = await changeTool(courseId, second.id);
    expect(changed.status).toBe(200);
    expect(changed.body).toMatchObject({ content: { kind: 'lti', toolId: second.id } });
    expect(await reported(courseId)).toEqual({ scores: [], done: true });
  });

  it('gives the old score back when the old tool is chosen again', async () => {
    const { courseId, learner, first, second } = await courseWithLearner();
    await send(await open(learner, courseId, first), 8);
    await changeTool(courseId, second.id);
    expect((await changeTool(courseId, first.id)).status).toBe(200);
    expect(await reported(courseId)).toEqual({ scores: [0.8], done: true });
  });

  it('lets who is half way go on in the new tool, which completes the course', async () => {
    const { courseId, learner, first, second } = await courseWithLearner();
    await send(await open(learner, courseId, first), 3, false);
    await changeTool(courseId, second.id);
    expect(await reported(courseId)).toEqual({ scores: [], done: false });

    expect(await send(await open(learner, courseId, second), 9)).toBe(204);
    expect(await reported(courseId)).toEqual({ scores: [0.9], done: true });
  });

  it('refuses what the old tool sends later', async () => {
    const { courseId, learner, first, second } = await courseWithLearner();
    const old = await open(learner, courseId, first);
    await changeTool(courseId, second.id);
    expect(await send(old, 8)).toBe(404);
    expect(await reported(courseId)).toEqual({ scores: [], done: false });
  });

  it('lets the old tool be removed once no course opens it', async () => {
    const { courseId, learner, first, second } = await courseWithLearner();
    expect((await admin.call('delete', `/admin/lti/tools/${first.id}`)).status).toBe(409);
    await send(await open(learner, courseId, first), 8);
    await changeTool(courseId, second.id);
    expect((await admin.call('delete', `/admin/lti/tools/${first.id}`)).status).toBe(204);
  });
});

describe('another link at the same tool', () => {
  it('keeps the score', async () => {
    const { courseId, learner, first } = await courseWithLearner();
    await send(await open(learner, courseId, first), 8);
    expect((await changeTool(courseId, first.id, `${TOOL}/launch/other`)).status).toBe(200);
    expect(await reported(courseId)).toEqual({ scores: [0.8], done: true });
  });
});
