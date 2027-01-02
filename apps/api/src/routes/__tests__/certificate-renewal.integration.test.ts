import { CertificateRenewal, CourseProgress, MyCourse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  awardsOf,
  dayIn,
  expiresIn,
  finishCourse,
  giveCertificates,
  openTestDb,
  seedEnrolment,
  seedOrganisation,
  stored,
  type OpenTestDb,
  type SeededEnrolment,
} from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import {
  commit,
  openPlayerWorld,
  play,
  playable,
  sessionOf,
} from '../../scorm/__tests__/player-world.js';
import { registerCertificateRenewalRoute } from '../certificate-renewal.js';

let t: OpenTestDb;
let who: SeededEnrolment;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  who = await seedEnrolment(t.db, await seedOrganisation(t.db));
});

const renewAs = ({ userId, organisationId } = who) =>
  request(
    testApp(
      (api) => registerCertificateRenewalRoute(api, () => t.db),
      signedInAs({ ...PERSON, id: userId, organisationId, roles: [], permissions: [] }),
    ).app,
  ).post(`/me/courses/${who.courseId}/certificate/renewal`);

async function certified(days: number) {
  await giveCertificates(t.db, who);
  await finishCourse(t.db, who);
  await expiresIn(t.db, who, days);
}

it('begins a renewal for whoever asks, once', async () => {
  await certified(20);
  const [award] = await awardsOf(t.db, who);
  const { body } = await renewAs().expect(200);
  expect(CertificateRenewal.parse(body)).toEqual({
    startedAt: expect.any(String),
    certificateId: award.id,
    expiresOn: dayIn(20),
  });
  const again = await renewAs().expect(409);
  expect(again.body.error.details).toMatchObject([{ path: 'renewal.running' }]);
});

it('says why not, and changes nothing', async () => {
  await certified(61);
  const before = await stored.everything(t.db);
  const { body } = await renewAs().expect(409);
  expect(body.error).toMatchObject({
    code: 'conflict',
    message: 'You can renew from 60 days before the certificate expires',
    details: [{ path: 'renewal.too_early' }],
  });
  expect(await stored.everything(t.db)).toEqual(before);
});

it('says that nobody assigns the course any more', async () => {
  await certified(20);
  await t.db
    .update(schema.enrolments)
    .set({ byHand: false })
    .where(eq(schema.enrolments.id, who.id));
  const { body } = await renewAs().expect(409);
  expect(body.error.details).toMatchObject([{ path: 'renewal.not_assigned' }]);
});

it('knows no course of another company, and no enrollment of another person', async () => {
  await certified(20);
  const other = await seedEnrolment(t.db, await seedOrganisation(t.db));
  await renewAs(other).expect(404);
  const { body } = await renewAs({ ...who, userId: other.userId });
  expect(body.error.code).toBe('not_enrolled');
  expect(await awardsOf(t.db, who)).toHaveLength(1);
});

it('shows admins the old score until there is a new final one', async () => {
  const w = await openPlayerWorld();
  const manager = await w.actor(['manager']);
  const at = await playable(w);
  const [{ id }] = await stored.enrolmentsOf(w.db, at.learner.id);
  const learner = { id, organisationId: w.org, userId: at.learner.id, courseId: at.courseId };
  await giveCertificates(w.db, learner);
  const say = async (status: string, raw: string, end?: string) => {
    const played = await play(at);
    await sessionOf(w, played);
    const values = { 'cmi.core.score.raw': raw, 'cmi.core.lesson_status': status };
    await commit(w, played, 0, values, end);
  };
  const seen = async () => {
    const { body } = await manager.call('get', `/progress/courses/${at.courseId}/learners`);
    const [{ scores, renewing, completedAt }] = CourseProgress.parse(body).items;
    return { raw: scores.map((score) => score.raw), renewing, completedAt };
  };
  const mine = async () =>
    MyCourse.parse((await at.learner.call('get', `/me/courses/${at.courseId}`)).body);
  await say('passed', '90', 'finish');
  await expiresIn(w.db, learner, 10);
  const first = await seen();
  expect(first).toMatchObject({ raw: [90], completedAt: expect.any(String) });
  expect(first.renewing).toBeUndefined();
  expect(await mine()).toMatchObject({ state: 'completed' });
  const renewal = `/me/courses/${at.courseId}/certificate/renewal`;
  expect((await at.learner.call('post', renewal)).status).toBe(200);
  expect(await seen()).toEqual({ ...first, renewing: true });
  await say('incomplete', '20');
  expect(await seen()).toEqual({ ...first, renewing: true });
  expect(await mine()).toMatchObject({ state: 'in_progress', renewing: true });
  await say('passed', '95', 'finish');
  expect(await seen()).toEqual({ ...first, raw: [95] });
  expect(await mine()).toMatchObject({ state: 'completed', completedAt: first.completedAt });
  await w.close();
});
