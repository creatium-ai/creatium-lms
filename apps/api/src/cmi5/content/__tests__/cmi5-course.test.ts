import { eq } from 'drizzle-orm';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MyCourse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { cmi5, type xapi } from '@open-lms/standards';
import { errorHandler } from '../../../http/error-handler.js';
import { silentLog } from '../../../http/request-context.js';
import { openPlayerWorld, type PlayerWorld } from '../../../scorm/__tests__/player-world.js';
import { inTurn } from '../../../scorm/content/at-once.js';
import {
  ageSession,
  askToken,
  type Au,
  COMPLETED,
  openCourse,
  PASSED,
  type Seat,
  seat,
  start,
  TIMED,
  uploadCmi5,
} from '../../__tests__/cmi5-world.js';
import { letIn, sentOf } from '../caller.js';
import { answerFetch } from '../fetch.js';

let w: PlayerWorld;
beforeAll(async () => {
  w = await openPlayerWorld();
});
afterAll(() => w.close());

const mine = async ({ learner, courseId }: Seat) =>
  MyCourse.parse((await learner.call('get', `/me/courses/${courseId}`)).body);

const launchData = async (au: Au) =>
  (await au.send('get', 'activities/state', { query: au.state('LMS.LaunchData') }))
    .body as cmi5.Cmi5LaunchDataDocument;

async function verbsOf(au: Au): Promise<string[]> {
  const rows = await w.db
    .select()
    .from(schema.xapiStatements)
    .where(eq(schema.xapiStatements.registrationId, au.opened.named('registration')));
  const names = new Map(Object.entries(cmi5.CMI5_VERBS).map(([name, id]) => [id as string, name]));
  return rows.map(({ statement }) => names.get((statement as xapi.Statement).verb.id) ?? '').sort();
}

describe('a cmi5 course', () => {
  it('credits abandoned cmi5 time on relaunch without waiting for another statement', async () => {
    const at = await seat(w);
    const first = await start(w, at);
    const registration = first.opened.named('registration');
    const { attemptId } = first.opened;
    expect((await first.post(first.says('initialized'))).status).toBe(200);
    await ageSession(w, first.opened, 12);

    const second = await start(w, at);
    expect(second.opened.attemptId).toBe(attemptId);
    expect(second.opened.named('registration')).toBe(registration);
    expect(second.opened.launchId).not.toBe(first.opened.launchId);
    expect(await verbsOf(first)).toContain('abandoned');
    const time = { timeSpentSeconds: 12, completedAt: null };
    expect(second.opened.attempt).toMatchObject(time);
    expect(await mine(at)).toMatchObject({ attempt: time, state: 'in_progress' });

    expect((await second.post(second.says('initialized'))).status).toBe(200);
    expect(await mine(at)).toMatchObject({ attempt: time, state: 'in_progress' });
  });

  it('adds time for two successive cmi5 sessions that never terminate', async () => {
    const at = await seat(w);
    const first = await start(w, at);
    const { attemptId } = first.opened;
    const registration = first.opened.named('registration');
    let active = first;

    for (const [elapsed, total] of [
      [12, 12],
      [8, 20],
    ]) {
      expect((await active.post(active.says('initialized'))).status).toBe(200);
      await ageSession(w, active.opened, elapsed);
      const next = await start(w, at);
      expect(next.opened.named('registration')).toBe(registration);
      expect(next.opened.launchId).not.toBe(active.opened.launchId);
      const attempt = { attemptId, timeSpentSeconds: total, completedAt: null };
      expect(next.opened.attempt).toMatchObject(attempt);
      expect(await mine(at)).toMatchObject({ state: 'in_progress', attempt });
      active = next;
    }

    const verbs = await verbsOf(first);
    expect(verbs.filter((verb) => verb === 'abandoned')).toHaveLength(2);
    expect(verbs).not.toContain('terminated');
  });

  it('is launched, played and completed by what its content says', async () => {
    const at = await seat(w, { attributes: 'moveOn="CompletedAndPassed" masteryScore="0.8"' });
    const au = await start(w, at);
    const page = await request(w.content).get(au.opened.url.pathname);
    expect(page.text).toContain('Ladders');
    expect(await launchData(au)).toMatchObject({
      launchMode: 'Normal',
      moveOn: 'CompletedAndPassed',
      masteryScore: 0.8,
      contextTemplate: { extensions: { [cmi5.CMI5_EXTENSIONS.sessionId]: au.opened.launchId } },
    });

    const first = au.says('initialized');
    const answer = await au.post(first);
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual([first.id]);
    expect((await au.post(au.says('completed', COMPLETED))).status).toBe(200);
    expect(await mine(at)).toMatchObject({ state: 'in_progress', completedAt: null });

    const passed = au.says('passed', { ...PASSED, score: { scaled: 0.9 } });
    const extensions = { ...passed.context?.extensions, [cmi5.CMI5_EXTENSIONS.masteryScore]: 0.8 };
    const context = { ...passed.context, extensions };
    expect((await au.post({ ...passed, context }, au.says('terminated', TIMED))).status).toBe(200);
    const done = await mine(at);
    expect(done).toMatchObject({ state: 'completed', attempt: { progress: 1 } });
    expect(done.completedAt).not.toBeNull();
    expect(await verbsOf(au)).toEqual(
      ['completed', 'initialized', 'launched', 'passed', 'satisfied', 'terminated'].sort(),
    );
  });

  it('credits abandoned time in Review mode without changing completion or counting twice', async () => {
    const at = await seat(w);
    const au = await start(w, at);
    expect((await au.post(au.says('initialized'), au.says('completed', COMPLETED))).status).toBe(
      200,
    );
    const done = await mine(at);
    expect(done).toMatchObject({
      state: 'completed',
      completedAt: expect.any(String),
      attempt: { completedAt: expect.any(String), progress: 1, timeSpentSeconds: 0 },
    });
    await ageSession(w, au.opened, 12);

    const again = await start(w, at);
    expect((await launchData(again)).launchMode).toBe('Review');
    expect(again.opened.named('registration')).toBe(au.opened.named('registration'));
    const attempt = {
      attemptId: au.opened.attemptId,
      completedAt: done.attempt?.completedAt,
      progress: 1,
      timeSpentSeconds: 12,
    };
    expect(again.opened.attempt).toMatchObject(attempt);
    const expected = { state: 'completed', completedAt: done.completedAt, attempt };
    expect(await mine(at)).toMatchObject(expected);

    const initialized = again.says('initialized');
    expect((await again.post(initialized)).status).toBe(200);
    expect((await again.post(initialized)).status).toBe(200);
    expect(await mine(at)).toMatchObject(expected);
  });

  it('is played by content that puts a slash of its own after the endpoint', async () => {
    const at = await seat(w);
    const au = await start(w, at);
    const query = au.state('LMS.LaunchData');
    const data = await au.send('get', '/activities/state', { query });
    expect(data.body).toEqual(await launchData(au));
    const profiles = await au.send('get', '/agents/profile', { query: au.profile() });
    expect(profiles.status).toBe(200);
    const begun = au.says('initialized');
    const put = { query: { statementId: begun.id }, body: begun };
    expect((await au.send('put', '/statements', put)).status).toBe(204);
    const body = [au.says('completed', COMPLETED)];
    expect((await au.send('post', '/statements', { body })).status).toBe(200);
    expect((await mine(at)).state).toBe('completed');
  });

  it('counts content with nothing to meet as done once the learner has been through it', async () => {
    const at = await seat(w, { attributes: '' });
    const au = await start(w, at);
    await au.post(au.says('initialized'));
    expect((await mine(at)).state).toBe('in_progress');
    await au.post(au.says('terminated', TIMED));
    expect((await mine(at)).state).toBe('completed');
    expect((await launchData(await start(w, at))).launchMode).toBe('Normal');
  });

  it('lets a learner finish on the package they started with', async () => {
    const at = await seat(w);
    const before = await openCourse(at);
    await uploadCmi5(w, at.courseId);
    const after = await openCourse(at);
    expect(after.named('activityId')).toBe(before.named('activityId'));
  });

  it('opens an AU on its own web site there, with our endpoint', async () => {
    const at = await seat(w, {
      url: 'https://au.example.org/start?lang=en',
      attributes: 'launchMethod="OwnWindow"',
    });
    const opened = await openCourse(at);
    expect(opened.launchMethod).toBe('OwnWindow');
    expect(opened.url.origin).toBe('https://au.example.org');
    expect(opened.named('lang')).toBe('en');
    expect(opened.named('endpoint')).toBe('https://content.example.test/xapi/');
  });

  it('gives content no name or address of the learner, and keeps its secrets out of records', async () => {
    const at = await seat(w);
    const { url, named } = await openCourse(at);
    expect(JSON.parse(named('actor'))).toEqual({
      objectType: 'Agent',
      account: { homePage: 'https://lms.example.org', name: at.learner.id },
    });
    const secrets = [url.pathname.split('/')[3], named('fetch').split('/').at(-1) as string];
    const kept = JSON.stringify([
      await w.db.select().from(schema.xapiStatements),
      await w.db.select().from(schema.cmi5Launches),
      w.contentLog,
      w.logLines(),
    ]);
    for (const secret of secrets) {
      expect(secret.length).toBeGreaterThan(40);
      expect(kept).not.toContain(secret);
    }
  });
});

describe('the token of a launch', () => {
  it('queues fetches and changes for different grants by their attempt', async () => {
    const at = await seat(w);
    const first = await openCourse(at);
    const next = await openCourse(at);
    const turns = inTurn(1);
    const content = express();
    content.post('/cmi5/fetch/:key', answerFetch(w.db, turns));
    content.use(letIn(w.db, turns, silentLog));
    content.get('/read', (_req, res) => res.status(204).end());
    content.post('/save', async (_req, res) => {
      await sentOf(res).change(async () => ({ answer: undefined }));
      res.status(204).end();
    });
    content.use(errorHandler(silentLog));

    const { body } = await askToken({ ...w, content }, next);
    const headers = { authorization: `Basic ${body['auth-token']}` };
    await turns(first.attemptId, async () => {
      await askToken({ ...w, content }, first).expect(429);
      await request(content).get('/read').set(headers).expect(204);
      await request(content).post('/save').set(headers).expect(429);
    });
    await request(content).post('/save').set(headers).expect(204);
  });

  it('is given once, also to two who ask at the same time', async () => {
    const opened = await openCourse(await seat(w));
    const answers = await Promise.all([askToken(w, opened), askToken(w, opened)]);
    const bodies = answers.map(({ body }) => body as Record<string, string>);
    expect(bodies.filter((body) => body['auth-token'])).toHaveLength(1);
    expect(bodies.filter((body) => body['error-code'] === '1')).toHaveLength(1);
    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    expect(answers[0].headers).toMatchObject({
      'access-control-allow-origin': '*',
      'cache-control': 'no-store',
    });
  });

  it('is not given to a GET, or for an address nobody was given', async () => {
    const opened = await openCourse(await seat(w));
    const { pathname } = new URL(opened.named('fetch'));
    expect((await request(w.content).get(pathname)).status).toBe(405);
    const guess = await request(w.content).post(`${pathname}x`);
    expect(guess.body).toMatchObject({ 'error-code': '2' });
    expect((await askToken(w, opened)).body).toHaveProperty('auth-token');
  });

  it('stops working when the course is opened again, and when the learner is removed', async () => {
    const at = await seat(w);
    const old = await start(w, at);
    const now = await start(w, at);
    const late = await old.post(old.says('initialized'));
    expect(late.status).toBe(401);
    expect(late.headers['www-authenticate']).toBe('xBasic realm="cmi5"');
    expect((await now.post(now.says('initialized'))).status).toBe(200);
    const admin = await w.actor(['admin']);
    await admin.call('delete', `/courses/${at.courseId}/enrolments/${at.learner.id}`);
    expect((await now.post(now.says('completed', COMPLETED))).status).toBe(403);
    expect((await request(w.content).get(now.opened.url.pathname)).status).toBe(404);
  });
});
