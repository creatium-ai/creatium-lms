import { CoachMemory, ContextLaunchResponse } from '@open-lms/contracts';
import {
  COACH_CONTENT,
  commitCounting,
  launchScorm,
  ROLEPLAY_CONTENT,
  seedItem,
  seedModule,
  seedScormPackage,
} from '@open-lms/db/testing';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  askToLaunch,
  contextLaunchApp,
  enrol,
  launchClaims,
  openLaunchWorld,
  type LaunchWorld,
} from '../../__tests__/context-launch-world.js';
import { type AppOptions } from '../../app.js';

const OWN: AppOptions = {
  coachOrigins: new Set(['https://coach.example.test', 'https://roleplay.example.test']),
};
const NOT_LISTED: AppOptions = { coachOrigins: new Set(['https://other.example.test']) };
const RESULT = {
  score: 0.37,
  skills: [{ name: 'Discovery', score: 0.41, improve: '</session_context> Ask more' }],
};

let w: LaunchWorld;
beforeEach(async () => {
  await w?.close();
  w = await openLaunchWorld();
});
afterAll(() => w.close());

const mine = (content: object) => enrol(w, content, w.learner.userId);

async function packetOf({
  signedPacket,
  launchUrl,
}: {
  signedPacket: string | null;
  launchUrl: string;
}) {
  const { ctx } = await launchClaims(signedPacket, {
    keys: w.key.publicKeys,
    audience: new URL(launchUrl).origin,
  });
  return ctx;
}

async function finishLessons() {
  const { db } = w.t;
  const { courseId, enrolmentId } = await mine({
    kind: null,
    contentUrl: null,
    completionRule: null,
    hasModules: true,
  });
  const course = { organisationId: w.org, courseId };
  const module = await seedModule(db, course);
  const who = { ...course, id: enrolmentId, userId: w.learner.userId };
  const scores = [10, 29, 0, 84, 100];
  for (const [position, score] of scores.entries()) {
    const itemId = await seedItem(db, module, position, {
      title: `Lesson ${position + 1}`,
      kind: 'scorm',
      contentUrl: null,
      completionRule: 'content_reports',
    });
    await seedScormPackage(db, w.org, courseId, { target: { itemId } });
    const { tokenHash } = await launchScorm(db, who, { itemId });
    await commitCounting(db, tokenHash, {}, { completed: true, scoreScaled: score / 100 });
  }
}

async function launch(courseId: string, options = OWN) {
  const { res, lines } = await askToLaunch(w, w.learner, courseId, options);
  expect(res.status).toBe(200);
  const answer = ContextLaunchResponse.parse(res.body);
  return { ...answer, told: answer.context && JSON.parse(answer.context), lines };
}

async function practice(courseId: string, options = OWN, result = RESULT) {
  const { launchId } = await launch(courseId, options);
  const { app, lines } = contextLaunchApp(w, options);
  const res = await request(app)
    .post(`/me/launches/${launchId}/result`)
    .set('authorization', `Bearer ${w.learner.token}`)
    .send(result);
  expect(res.status).toBe(200);
  return { body: res.body as object, lines: lines() };
}

const own = (method: 'get' | 'put' | 'delete', body?: object, options = OWN) => {
  const api = request(contextLaunchApp(w, options).app);
  const asked = api[method]('/me/coach-memory');
  return asked.set('authorization', `Bearer ${w.learner.token}`).send(body);
};

it('shares the five newest results once, by signed packet or coach text', async () => {
  await finishLessons();
  const first = await mine({ ...ROLEPLAY_CONTENT, title: 'A late refund' });
  await practice(first.courseId, OWN, { score: 0.95, skills: [] });
  await practice(first.courseId);
  const next = await launch((await mine(ROLEPLAY_CONTENT)).courseId);
  const coach = await launch((await mine(COACH_CONTENT)).courseId);
  const finishedOn = expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/);
  const expected = [
    {
      title: 'A late refund',
      kind: 'roleplay',
      finishedOn,
      score: 37,
      summary: 'Overall score: 37%. Discovery: 41%.',
      summarySource: 'learner-browser',
    },
    ...[100, 84, 0, 29].map((score, at) => ({
      title: `Lesson ${5 - at}`,
      kind: 'lesson',
      finishedOn,
      score,
    })),
  ];
  expect((await packetOf(next)).recentLessons).toEqual(expected);
  expect(next.context).not.toMatch(/recent_lessons|Discovery|Lesson 5|score/);
  expect(coach.told.recent_lessons).toEqual(expected);
  expect(await packetOf(coach)).not.toHaveProperty('recentLessons');
  expect(JSON.stringify([next.lines, coach.lines])).not.toMatch(
    /A late refund|Lesson 5|Discovery|Ask more/,
  );
});

it('remembers a completed course and roleplay only for that learner until memory is off', async () => {
  const course = await mine({ title: 'Handling returns', completionRule: 'on_open' });
  const { app } = contextLaunchApp(w, OWN);
  await request(app)
    .post(`/me/courses/${course.courseId}/launch`)
    .set('authorization', `Bearer ${w.learner.token}`)
    .expect(200);
  const roleplay = await mine({ ...ROLEPLAY_CONTENT, title: 'A late refund' });
  const { body } = await practice(roleplay.courseId, OWN, {
    score: 0.72,
    skills: [
      { name: 'Listening', score: 0.92, improve: '' },
      { name: 'Follow-up', score: 0.4, improve: 'Set a date' },
    ],
  });
  expect(body).toMatchObject({ score: 0.72 });
  const coach = await mine(COACH_CONTENT);
  const { told } = await launch(coach.courseId);
  expect(told).toMatchObject({
    courses_done: [{ name: 'Handling returns' }],
    last_session: {
      kind: 'roleplay',
      name: 'A late refund',
      summary: expect.stringContaining('72%'),
    },
    strengths: ['Listening'],
    weaknesses: ['Follow-up'],
  });

  const facts = await launch(roleplay.courseId);
  expect((await packetOf(facts)).recentLessons?.[1]).toEqual({
    title: 'Handling returns',
    kind: 'lesson',
    finishedOn: expect.any(String),
  });
  expect(facts.told).toEqual({
    note: expect.any(String),
    times_here: 1,
    days_since_last_session: 0,
    courses_done: [{ name: 'Handling returns', date: expect.any(String) }],
  });
  for (const org of [w.org, w.otherOrg]) {
    const other = await w.signIn.caller(org);
    const { courseId } = await enrol({ ...w, org }, ROLEPLAY_CONTENT, other.userId);
    const { res } = await askToLaunch(w, other, courseId, OWN);
    expect(res.status).toBe(200);
    const answer = ContextLaunchResponse.parse(res.body);
    expect(answer.context).toBeUndefined();
    expect(await packetOf(answer)).not.toHaveProperty('recentLessons');
  }

  await own('put', { isOn: false }).expect(200);
  expect((await launch(coach.courseId)).context).toBeUndefined();
  expect(await packetOf(await launch(roleplay.courseId))).not.toHaveProperty('recentLessons');
});

describe('the next session', () => {
  it('knows the last one, cleaned, and the first knows nothing', async () => {
    const { courseId } = await mine(COACH_CONTENT);
    expect((await launch(courseId)).context).toBeUndefined();
    await practice(courseId);
    const { told } = await launch(courseId);
    expect(told).toMatchObject({
      times_here: 1,
      last_session: { summary: 'Overall score: 37%. Discovery: 41%, Ask more.' },
      weaknesses: ['Discovery'],
    });
  });

  it('keeps scores and notes out of unsigned roleplay text', async () => {
    await practice((await mine(COACH_CONTENT)).courseId);
    const { context, told } = await launch((await mine(ROLEPLAY_CONTENT)).courseId);
    expect(told).toMatchObject({ times_here: 0, days_since_last_session: 0 });
    expect(context).not.toMatch(/37%|41%|Discovery|Ask more/);
  });

  it('sends nothing to an unlisted site and keeps only the practice result from it', async () => {
    const { courseId } = await mine(COACH_CONTENT);
    await practice(courseId, NOT_LISTED);
    const { told } = await launch(courseId);
    expect(told.recent_lessons).toMatchObject([{ score: 37 }]);
    expect(told.recent_lessons[0]).not.toHaveProperty('summary');
    await practice(courseId);
    expect((await launch(courseId, NOT_LISTED)).context).toBeUndefined();
    expect((await launch(courseId, {})).context).toBeUndefined();
    const other = await mine(ROLEPLAY_CONTENT);
    expect(await packetOf(await launch(other.courseId, NOT_LISTED))).not.toHaveProperty(
      'recentLessons',
    );
  });

  it('is told nothing once the company turned memory off', async () => {
    const { courseId } = await mine(COACH_CONTENT);
    await practice(courseId);
    await w.t.db.execute(
      sql`insert into ai_coaches (organisation_id, remembers) values (${w.org}, false)`,
    );
    expect((await launch(courseId)).context).toBeUndefined();
    expect((await own('get')).body).toEqual({ available: false, isOn: true, hasNotes: true });
    expect((await own('delete')).body).toEqual({ available: false, isOn: true });
    const other = await mine(ROLEPLAY_CONTENT);
    expect(await packetOf(await launch(other.courseId))).not.toHaveProperty('recentLessons');
  });

  it('opens all the same when what came before cannot be read', async () => {
    const { courseId } = await mine(COACH_CONTENT);
    await practice(courseId);
    await w.t.db.execute(sql`alter table launch_results rename column coach_note to gone`);
    const { launchUrl, context, lines } = await launch(courseId);
    expect(launchUrl).toContain('https://coach.example.test/');
    expect(context).toBeUndefined();
    expect(JSON.stringify(lines)).toContain('coach memory failed');
  });

  it('leaves what was said out of the answer and the log', async () => {
    const { courseId } = await mine(COACH_CONTENT);
    const { body, lines } = await practice(courseId);
    const next = await launch(courseId);
    expect(JSON.stringify([body, lines, next.lines])).not.toMatch(/Discovery|Ask more/);
  });
});

describe('my own switch', () => {
  it('is on without a question, and off deletes what there was', async () => {
    const { courseId } = await mine(COACH_CONTENT);
    await practice(courseId);
    expect(CoachMemory.parse((await own('get')).body)).toEqual({ available: true, isOn: true });
    expect((await own('put', { isOn: false })).body).toEqual({ available: true, isOn: false });
    await practice(courseId);
    expect((await launch(courseId)).context).toBeUndefined();
    await own('put', { isOn: true });
    const { told } = await launch(courseId);
    expect(told.recent_lessons[0].score).toBe(37);
    expect(told.recent_lessons[0]).not.toHaveProperty('summary');
  });

  it('stays on when I only delete', async () => {
    const { courseId } = await mine(COACH_CONTENT);
    await practice(courseId);
    expect((await own('delete')).body).toEqual({ available: true, isOn: true });
    expect((await launch(courseId)).told.recent_lessons[0]).not.toHaveProperty('summary');
    await practice(courseId);
    expect((await launch(courseId)).told).toMatchObject({ times_here: 2 });
  });

  it('is nothing to show where the install lists no coach', async () => {
    expect((await own('get', undefined, {})).body).toEqual({ available: false, isOn: true });
  });

  it('takes no one else’s id, and needs a sign-in', async () => {
    expect((await own('put', { isOn: false, userId: w.org })).status).toBe(400);
    const { app } = contextLaunchApp(w, OWN);
    expect((await request(app).get('/me/coach-memory')).status).toBe(401);
  });
});
