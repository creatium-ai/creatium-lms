import { schema } from '@open-lms/db';
import { seedCourse } from '@open-lms/db/testing';
import { lti } from '@open-lms/standards';
import {
  formOf,
  ltiOptions,
  testTool,
  TOOL,
  type Login,
  type TestTool,
} from '../../__tests__/lti-tool.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { type LtiOptions } from '../context.js';

export interface ToolWorld extends World {
  tool: TestTool;
  admin: Actor;
}

export async function openToolWorld(options: Partial<LtiOptions> = {}): Promise<ToolWorld> {
  const tool = await testTool(() => world.server);
  const world: World = await openWorld({ lti: ltiOptions({ fetch: tool.fetch, ...options }) });
  return { ...world, tool, admin: await world.actor(['it_admin']) };
}

export interface Started {
  login: Login;
  toolId: string;
  clientId: string;
  courseId: string;
  learner: Actor;
  attemptId: string;
  launchId: string;
}

async function courseOf(
  db: World['db'],
  organisationId: string,
  ltiToolId: string,
  userId: string,
) {
  const courseId = await seedCourse(db, organisationId, {
    kind: 'lti',
    ltiToolId,
    contentUrl: `${TOOL}/launch`,
    completionRule: 'tool_reports',
  });
  await db.insert(schema.enrolments).values({ organisationId, userId, courseId });
  return courseId;
}

/** An enrolled learner whose browser went to the tool, which has not asked who it is yet. */
export async function startedLearner(w: ToolWorld, tool: object = {}): Promise<Started> {
  const registered = await w.admin.call('post', '/admin/lti/tools', w.tool.registration(tool));
  const { id: toolId, platform } = registered.body as {
    id: string;
    platform: { clientId: string };
  };
  const learner = await w.actor();
  const courseId = await courseOf(w.db, w.org, toolId, learner.id);
  const launch = await learner.call('post', `/me/courses/${courseId}/launch`);
  const { attempt, lti: start } = launch.body as {
    attempt: { attemptId: string };
    lti: { launchId: string; startKey: string };
  };
  const { clientId } = platform;
  const ids = { toolId, clientId, courseId, attemptId: attempt.attemptId };
  return { ...ids, learner, launchId: start.launchId, login: await w.tool.start(start) };
}

/** The same once the tool knows who came: what its id_token says of them and of the score. */
export async function launchedLearner(w: ToolWorld, tool: object = {}) {
  const started = await startedLearner(w, tool);
  const { nonce, sent } = w.tool.authenticate(started.login);
  const { id_token: idToken } = formOf((await sent).text).fields;
  const claims = await w.tool.verifyIdToken(idToken, started.clientId, nonce);
  const { lineitem: lineItem } = claims[lti.CLAIMS.ags] as { lineitem: string };
  return { ...started, claims, subject: claims.sub as string, lineItem };
}
