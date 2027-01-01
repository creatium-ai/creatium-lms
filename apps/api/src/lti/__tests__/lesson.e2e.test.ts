import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CourseModules, CourseProgress, MyOutline, RemovedItemList } from '@open-lms/contracts';
import { eq } from 'drizzle-orm';
import { schema } from '@open-lms/db';
import { seedCourse } from '@open-lms/db/testing';
import { lti } from '@open-lms/standards';
import { formOf, LMS, TOOL, WEB } from '../../__tests__/lti-tool.js';
import { type Actor } from '../../__tests__/world.js';
import { openToolWorld, type ToolWorld } from './launched-learner.js';

// Everything goes through the API, as an author, a learner's browser and the tool use it.
let w: ToolWorld;

beforeAll(async () => {
  w = await openToolWorld();
});

afterAll(async () => {
  await w.close();
});

const CALL = `${TOOL}/launch?activity=call`;
const PITCH = `${TOOL}/launch?activity=pitch`;

interface Tool {
  toolId: string;
  clientId: string;
}

async function register(): Promise<Tool> {
  const res = await w.admin.call('post', '/admin/lti/tools', w.tool.registration());
  const { id, platform } = res.body as { id: string; platform: { clientId: string } };
  return { toolId: id, clientId: platform.clientId };
}

const lesson = ({ toolId }: Tool, title: string, url: string) => ({
  title,
  content: { kind: 'lti', toolId, url },
});
const READING = { title: 'Read this', content: { kind: 'link', url: 'https://example.test/' } };

/** A published course with a page to read and two lessons that open the same tool. */
async function courseOf(tool: Tool) {
  const made = await w.admin.call('post', '/courses', { title: 'Sales calls' });
  const { id: courseId } = made.body as { id: string };
  const items = [READING, lesson(tool, 'A call', CALL), lesson(tool, 'A pitch', PITCH)];
  const modules = [{ title: 'One', items }];
  const saved = await w.admin.call('put', `/courses/${courseId}/modules`, { revision: 0, modules });
  expect(saved.status).toBe(200);
  expect((await w.admin.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  const [reading, call, pitch] = CourseModules.parse(saved.body).modules[0].items;
  return { courseId, reading, call, pitch };
}

async function enrol(courseId: string): Promise<Actor> {
  const learner = await w.actor();
  const enrolment = { organisationId: w.org, userId: learner.id, courseId };
  await w.db.insert(schema.enrolments).values(enrolment);
  return learner;
}

const launch = (learner: Actor, courseId: string, itemId: string) =>
  learner.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);

interface Start {
  attempt: { attemptId: string };
  lti: { launchId: string; startKey: string };
}

/** What the learner's browser is answered when it opens the launch it was given. */
async function startOf({ body }: { body: unknown }) {
  const { launchId, startKey } = (body as Start).lti;
  const form = { launch: launchId, key: startKey };
  const res = await w.tool.raw().post('/lti/start').set('Origin', WEB).type('form').send(form);
  return { launchId, res };
}

/** The learner's browser opens the lesson, and the tool learns who came and for what. */
async function open(learner: Actor, courseId: string, itemId: string, { clientId }: Tool) {
  const res = await launch(learner, courseId, itemId);
  expect(res.status).toBe(200);
  const started = res.body as Start;
  const login = await w.tool.start(started.lti);
  const { nonce, sent } = w.tool.authenticate(login);
  const { id_token: idToken } = formOf((await sent).text).fields;
  const claims = await w.tool.verifyIdToken(idToken, clientId, nonce);
  const ags = claims[lti.CLAIMS.ags] as { lineitem: string; lineitems: string };
  return { started, claims, ags, clientId, subject: claims.sub as string };
}

type Opened = Awaited<ReturnType<typeof open>>;

async function send({ clientId, subject, ags }: Opened, scoreGiven: number, at = Date.now()) {
  const { body } = await w.tool.askToken(await w.tool.assertion(clientId));
  const token = (body as { access_token: string }).access_token;
  const res = await w.tool.postScore(token, ags.lineitem, {
    userId: subject,
    scoreGiven,
    scoreMaximum: 10,
    activityProgress: 'Completed',
    gradingProgress: 'FullyGraded',
    timestamp: new Date(at).toISOString(),
  });
  return res;
}

/** What the People tab of the course reads of its one learner. */
async function progressOf(courseId: string) {
  const res = await w.admin.call('get', `/progress/courses/${courseId}/learners`);
  return CourseProgress.parse(res.body).items[0];
}

describe('a lesson that opens an outside tool', () => {
  it('is told to the tool as the thing it opens, inside its course', async () => {
    const tool = await register();
    const { courseId, call } = await courseOf(tool);
    const { claims, ags } = await open(await enrol(courseId), courseId, call.id, tool);
    expect(claims[lti.CLAIMS.resourceLink]).toEqual({ id: call.id, title: 'A call' });
    expect(claims[lti.CLAIMS.context]).toMatchObject({ id: courseId, title: 'Sales calls' });
    expect(claims[lti.CLAIMS.targetLinkUri]).toBe(CALL);
    expect(ags.lineitems).toBe(`${LMS}/lti/contexts/${courseId}/line-items`);
  });

  it('takes its own score, and the course is done once every lesson is', async () => {
    const tool = await register();
    const { courseId, reading, call, pitch } = await courseOf(tool);
    const learner = await enrol(courseId);
    const first = await open(learner, courseId, call.id, tool);
    const second = await open(learner, courseId, pitch.id, tool);
    expect(second.ags.lineitem).not.toBe(first.ags.lineitem);

    expect((await send(first, 6)).status).toBe(204);
    expect(await progressOf(courseId)).toMatchObject({
      completedAt: null,
      scores: [{ item: { id: call.id, title: 'A call' }, scaled: 0.6 }],
    });
    expect((await send(second, 9)).status).toBe(204);
    expect(await progressOf(courseId)).toMatchObject({ completedAt: null });

    const read = await launch(learner, courseId, reading.id);
    const { attemptId } = (read.body as Start).attempt;
    await learner.call('post', `/me/attempts/${attemptId}/complete`);
    const done = await progressOf(courseId);
    expect(done.completedAt).not.toBeNull();
    expect(done.scores).toMatchObject([
      { item: { id: call.id }, scaled: 0.6 },
      { item: { id: pitch.id }, scaled: 0.9 },
    ]);
  });

  it('is an outside tool in the outline of its learner, done by itself', async () => {
    const tool = await register();
    const { courseId, call, pitch } = await courseOf(tool);
    const learner = await enrol(courseId);
    await send(await open(learner, courseId, call.id, tool), 6);
    await open(learner, courseId, pitch.id, tool);
    const { body } = await learner.call('get', `/me/courses/${courseId}/outline`);
    const lessons = MyOutline.parse(body).modules[0].items;
    expect(lessons.map(({ kind, linkHost, state }) => [kind, linkHost, state])).toEqual([
      ['link', 'example.test', 'not_started'],
      ['lti', 'tool.example.test', 'completed'],
      ['lti', 'tool.example.test', 'in_progress'],
    ]);
  });

  it('gives the tool one score column for each lesson of the course', async () => {
    const tool = await register();
    const { courseId, call, pitch } = await courseOf(tool);
    const learner = await enrol(courseId);
    const { ags } = await open(learner, courseId, call.id, tool);
    await open(learner, courseId, pitch.id, tool);
    const { body } = await w.tool.askToken(
      await w.tool.assertion(tool.clientId),
      lti.AGS_SCOPES.lineItemReadOnly,
    );
    const token = (body as { access_token: string }).access_token;
    const read = async (query: object) =>
      JSON.parse(
        (
          await w.tool
            .raw()
            .get(new URL(ags.lineitems).pathname)
            .query(query)
            .set('Authorization', `Bearer ${token}`)
        ).text,
      ) as object[];
    expect(await read({})).toMatchObject([
      { id: ags.lineitem, resourceLinkId: call.id, label: 'A call' },
      { resourceLinkId: pitch.id, label: 'A pitch' },
    ]);
    expect(await read({ resource_link_id: pitch.id })).toMatchObject([
      { resourceLinkId: pitch.id },
    ]);
    expect(await read({ resource_link_id: courseId })).toEqual([]);
  });

  it('refuses a score once it was taken out of the course', async () => {
    const tool = await register();
    const { courseId, reading, call } = await courseOf(tool);
    const learner = await enrol(courseId);
    const opened = await open(learner, courseId, call.id, tool);
    const modules = [{ title: 'One', items: [{ id: reading.id, ...READING }] }];
    const saved = await w.admin.call('put', `/courses/${courseId}/modules`, {
      revision: 1,
      modules,
    });
    expect(saved.status).toBe(200);
    expect((await send(opened, 6)).status).toBe(404);
    expect((await launch(learner, courseId, call.id)).status).toBe(404);
  });

  it('keeps the grade of a restored lesson and corrects it on the same attempt', async () => {
    const tool = await register();
    const { courseId, reading, call } = await courseOf(tool);
    const learner = await enrol(courseId);
    const first = await open(learner, courseId, call.id, tool);
    const { attemptId } = first.started.attempt;
    const at = Date.now() - 10_000;
    expect((await send(first, 6, at)).status).toBe(204);

    const modules = [{ title: 'One', items: [{ id: reading.id, ...READING }] }];
    const course = `/courses/${courseId}`;
    expect((await w.admin.call('put', `${course}/modules`, { revision: 1, modules })).status).toBe(
      200,
    );
    expect((await send(first, 2, at + 1000)).status).toBe(404);
    const removed = `${course}/removed-items`;
    const { items } = RemovedItemList.parse((await w.admin.call('get', removed)).body);
    const { removal } = items.find((item) => item.id === call.id)!;
    const query = new URLSearchParams({ removal, wasPublished: 'true' });
    expect((await w.admin.call('post', `${removed}/${call.id}/restore?${query}`)).status).toBe(200);

    const weights = [{ itemId: call.id, weight: 1 }];
    const enabled = await w.admin.call('put', `${course}/grade-settings`, {
      was: { enabled: false },
      settings: { enabled: true, weights },
    });
    expect(enabled.status).toBe(200);
    const check = async (raw: number) => {
      const mine = await learner.call('get', `/me${course}/grades`);
      expect(mine.body).toMatchObject({ scores: [{ lessonId: call.id, raw }] });
      expect((await progressOf(courseId)).scores).toMatchObject([
        { item: { id: call.id }, scaled: raw / 10 },
      ]);
    };
    await check(6);
    const again = await open(learner, courseId, call.id, tool);
    expect(again.started.attempt.attemptId).toBe(attemptId);
    expect(again.ags.lineitem).toBe(first.ags.lineitem);
    expect((await send(again, 9, at + 2000)).status).toBe(204);
    await check(9);
    const { ltiResults } = schema;
    const rows = await w.db.select().from(ltiResults).where(eq(ltiResults.userId, learner.id));
    expect(rows).toMatchObject([{ attemptId, scoreGiven: 9 }]);
  });

  it('refuses a score of a person who never opened it, in words that are true for them', async () => {
    const tool = await register();
    const { courseId, call, pitch } = await courseOf(tool);
    const other = await open(await enrol(courseId), courseId, pitch.id, tool);
    const { subject } = await open(await enrol(courseId), courseId, call.id, tool);
    const res = await send({ ...other, subject }, 6);
    expect([res.status, res.body]).toEqual([
      403,
      { error: 'The person has not opened this, or can no longer take it' },
    ]);
  });

  it('does not open at an http address from when that was allowed', async () => {
    const tool = await register();
    const { courseId, call } = await courseOf(tool);
    const learner = await enrol(courseId);
    const plain = { contentUrl: 'http://tool.example.test/launch' };
    await w.db.update(schema.courseItems).set(plain).where(eq(schema.courseItems.id, call.id));
    const { launchId, res } = await startOf(await launch(learner, courseId, call.id));
    expect(res.status).toBe(409);
    expect(res.text).toContain('problem with the LMS');
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(w.logLines().filter((line) => line.launchId === launchId)).toMatchObject([
      { reason: 'http_address', courseId, itemId: call.id, toolId: tool.toolId },
    ]);
  });

  it('nor does a course that is a tool as a whole', async () => {
    const { toolId } = await register();
    const courseId = await seedCourse(w.db, w.org, {
      kind: 'lti',
      ltiToolId: toolId,
      contentUrl: 'http://tool.example.test/launch',
      completionRule: 'tool_reports',
    });
    const learner = await enrol(courseId);
    const { launchId, res } = await startOf(
      await learner.call('post', `/me/courses/${courseId}/launch`),
    );
    expect(res.status).toBe(409);
    expect(res.text).toContain('problem with the LMS');
    expect(res.headers['set-cookie']).toBeUndefined();
    const lines = w.logLines().filter((line) => line.launchId === launchId);
    expect(lines).toMatchObject([
      { msg: 'lti launch refused', reason: 'http_address', courseId, toolId },
    ]);
    expect(lines[0]).not.toHaveProperty('itemId');
  });

  it('writes lines with ids only, and the lesson among them', async () => {
    const tool = await register();
    const { courseId, call } = await courseOf(tool);
    const learner = await enrol(courseId);
    const opened = await open(learner, courseId, call.id, tool);
    await send(opened, 6);
    const { attemptId } = opened.started.attempt;
    const lines = w.logLines().filter((line) => line.itemId === call.id);
    expect(lines.map(({ msg }) => msg)).toEqual([
      'attempt started',
      'lti tool launched',
      'lesson completed',
    ]);
    expect(lines[1]).toMatchObject({ courseId, attemptId, toolId: tool.toolId });
    expect(JSON.stringify(lines)).not.toMatch(/A call|activity=|example/);
  });
});

it.each(['picker', 'learner'])(
  'logs a refused HTTP login for a %s without the address',
  async (kind) => {
    const registration = w.tool.registration({ deepLinkUrl: TOOL + '/list' });
    const saved = await w.admin.call('post', '/admin/lti/tools', registration);
    const { id: toolId } = saved.body as { id: string };
    const { courseId, call } = await courseOf({ toolId, clientId: '' });
    const learner = await enrol(courseId);
    const response =
      kind === 'picker'
        ? { body: { lti: (await w.admin.call('post', '/lti-tools/' + toolId + '/choices')).body } }
        : await launch(learner, courseId, call.id);
    const loginUrl = 'http://tool.example.test/login';
    await w.db.update(schema.ltiTools).set({ loginUrl }).where(eq(schema.ltiTools.id, toolId));
    const { launchId, res } = await startOf(response);
    expect(res.status).toBe(409);
    const lines = w.logLines().filter((line) => line.launchId === launchId);
    expect(lines).toMatchObject([{ msg: 'lti launch refused', reason: 'http_login', toolId }]);
    expect(JSON.stringify(lines)).not.toContain(loginUrl);
  },
);
