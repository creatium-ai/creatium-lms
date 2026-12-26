import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CourseModules } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { formOf, TOOL } from '../../__tests__/lti-tool.js';
import { openToolWorld, startedLearner, type Started, type ToolWorld } from './launched-learner.js';

// An admin changes the tool while a learner's browser is between the LMS and the tool.
let w: ToolWorld;

beforeAll(async () => {
  w = await openToolWorld();
});

afterAll(async () => {
  await w.close();
});

const NEW = `${TOOL}/new`;

type OnTheWay = Pick<Started, 'toolId' | 'login'>;

/** The same as `startedLearner`, with the tool as a lesson of the course. */
async function startedAtLesson(): Promise<OnTheWay> {
  const registered = await w.admin.call('post', '/admin/lti/tools', w.tool.registration());
  const { id: toolId } = registered.body as { id: string };
  const made = await w.admin.call('post', '/courses', { title: 'Sales calls' });
  const { id: courseId } = made.body as { id: string };
  const items = [{ title: 'A call', content: { kind: 'lti', toolId, url: `${TOOL}/launch` } }];
  const change = { revision: 0, modules: [{ title: 'One', items }] };
  const saved = await w.admin.call('put', `/courses/${courseId}/modules`, change);
  const [lesson] = CourseModules.parse(saved.body).modules[0].items;
  await w.admin.call('post', `/courses/${courseId}/publish`);
  const learner = await w.actor();
  const enrolment = { organisationId: w.org, userId: learner.id, courseId };
  await w.db.insert(schema.enrolments).values(enrolment);
  const launch = await learner.call('post', `/me/courses/${courseId}/items/${lesson.id}/launch`);
  const { lti } = launch.body as { lti: { launchId: string; startKey: string } };
  return { toolId, login: await w.tool.start(lti) };
}

const STARTS: [string, () => Promise<OnTheWay>][] = [
  ['a course that is a tool as a whole', () => startedLearner(w)],
  ['a lesson that is a tool', startedAtLesson],
];

describe.each(STARTS)('%s, whose tool moves after the launch has started', (_what, start) => {
  const moved = async () => {
    const { toolId, login } = await start();
    const change = { redirectUris: [NEW] };
    const { status } = await w.admin.call('patch', `/admin/lti/tools/${toolId}`, change);
    expect(status).toBe(200);
    return login;
  };

  it('posts nothing to the address the tool gave up', async () => {
    const res = await w.tool.authenticate(await moved()).sent;
    expect(res.status).toBe(400);
    expect(res.text).not.toMatch(/<form|id_token/);
  });

  it('signs in at the address the tool has now', async () => {
    const res = await w.tool.authenticate(await moved(), { redirect_uri: NEW }).sent;
    expect(res.status).toBe(200);
    const form = formOf(res.text);
    expect(form.action).toBe(NEW);
    expect(form.fields.id_token).toBeTruthy();
  });
});
