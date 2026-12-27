import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@open-lms/db';
import { seedCourse } from '@open-lms/db/testing';
import {
  formOf,
  ltiOptions,
  testTool,
  TOOL,
  type Login,
  type TestTool,
} from '../../__tests__/lti-tool.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const PLAIN = 'http://tool.example.test/launch';
const options = ltiOptions();

let world: World;
let tool: TestTool;
let admin: Actor;

beforeAll(async () => {
  tool = await testTool(() => world.server);
  world = await openWorld({ lti: { ...options, fetch: tool.fetch } });
  admin = await world.actor(['it_admin']);
});

afterAll(async () => {
  await world.close();
});

const allowHttp = (allowHttpTools: boolean): void => {
  if (options.settings.ok) {
    options.settings.settings.allowHttpTools = allowHttpTools;
  }
};

const sendsBackTo = (toolId: string, uri: string) =>
  world.db
    .update(schema.ltiTools)
    .set({ redirectUris: [uri] })
    .where(eq(schema.ltiTools.id, toolId));

/** A tool whose address for the signed launch was saved while http was allowed. */
async function plainTool(): Promise<string> {
  const { body } = await admin.call('post', '/admin/lti/tools', tool.registration());
  const { id } = body as { id: string };
  await sendsBackTo(id, PLAIN);
  return id;
}

const wholeCourse = async (toolId: string) => {
  const courseId = await seedCourse(world.db, world.org, {
    kind: 'lti',
    ltiToolId: toolId,
    contentUrl: `${TOOL}/launch`,
    completionRule: 'tool_reports',
  });
  return { courseId, path: `/me/courses/${courseId}/launch` };
};

const courseWithLesson = async (toolId: string) => {
  const made = await admin.call('post', '/courses', { title: 'Sales calls' });
  const { id: courseId } = made.body as { id: string };
  const content = { kind: 'lti', toolId, url: `${TOOL}/launch` };
  const modules = [{ title: 'One', items: [{ title: 'A call', content }] }];
  const saved = await admin.call('put', `/courses/${courseId}/modules`, { revision: 0, modules });
  expect((await admin.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  const [first] = (saved.body as { modules: { items: { id: string }[] }[] }).modules;
  return { courseId, path: `/me/courses/${courseId}/items/${first.items[0].id}/launch` };
};

const WAYS = [
  ['a course that is a tool as a whole', wholeCourse],
  ['a lesson', courseWithLesson],
] as const;

/** The learner's browser is at the tool, which now asks for the signed launch. */
async function atTheTool(make: (typeof WAYS)[number][1]) {
  const toolId = await plainTool();
  const { courseId, path } = await make(toolId);
  const learner = await world.actor();
  const enrolment = { organisationId: world.org, userId: learner.id, courseId };
  await world.db.insert(schema.enrolments).values(enrolment);
  const { lti } = (await learner.call('post', path)).body as {
    lti: { launchId: string; startKey: string };
  };
  return { toolId, launchId: lti.launchId, login: await tool.start(lti) };
}

const ask = (login: Login, more: Record<string, string> = {}) =>
  tool.authenticate(login, { redirect_uri: PLAIN, ...more }).sent;

describe.each(WAYS)('the signed launch of %s, for an address saved over http', (_what, make) => {
  it('goes nowhere once http is no longer allowed, and is not used up', async () => {
    const { toolId, launchId, login } = await atTheTool(make);
    const res = await ask(login);
    expect(res.status).toBe(409);
    expect(res.text).toContain('problem with the LMS');
    expect(res.text).not.toMatch(/id_token|tool\.example/);
    expect(
      world
        .logLines()
        .filter((line) => line.launchId === launchId)
        .at(-1),
    ).toMatchObject({
      msg: 'lti launch refused',
      reason: 'http_redirect',
    });
    await sendsBackTo(toolId, `${TOOL}/launch`);
    const { sent } = tool.authenticate(login);
    expect(formOf((await sent).text).fields.id_token).toBeDefined();
  });

  it('carries no error to that address either', async () => {
    const { login } = await atTheTool(make);
    const res = await ask(login, { response_type: 'code' });
    expect(res.status).toBe(409);
    expect(res.text).not.toMatch(/<form|tool\.example/);
  });

  it('is sent there where the install allows http', async () => {
    const { login } = await atTheTool(make);
    allowHttp(true);
    const res = await ask(login);
    allowHttp(false);
    const form = formOf(res.text);
    expect([form.action, typeof form.fields.id_token]).toEqual([PLAIN, 'string']);
  });
});
