import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ErrorBody, type Role } from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { createLogger } from '@open-lms/logger';
import { captureLogs } from '@open-lms/logger/testing';
import { PERSON, signedInAs } from '../../__tests__/test-app.js';
import { openWorld, type World } from '../../__tests__/world.js';
import { createApp } from '../../app.js';
import { anyOf, changesOverUnits, overUnits, type RouteInfo } from '../../http/route.js';

const ID = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';

const OVER_UNITS = overUnits('progress.read');

// Adding a route, or changing who may call one, means changing this list on purpose.
const EXPECTED: [RouteInfo['method'], string, RouteInfo['access']][] = [
  ['get', '/courses/:courseId/catalog', 'enrolments.manage'],
  ['put', '/courses/:courseId/catalog', 'enrolments.manage'],
  ['post', '/courses/:courseId/catalog/code', 'enrolments.manage'],
  ['post', '/me/catalog/code', 'signed-in'],
  ['get', '/me/catalog', 'signed-in'],
  ['put', '/me/catalog/:courseId', 'signed-in'],
  ['delete', '/me/catalog/:courseId', 'signed-in'],
  ['get', '/courses/:courseId/join-rules', 'enrolments.manage'],
  ['put', '/courses/:courseId/join-rules', 'enrolments.manage'],
  ['get', '/courses/:courseId/join-requests', 'enrolments.manage'],
  ['post', '/courses/:courseId/join-requests/answer', 'enrolments.manage'],
  ['get', '/admin/course-requests', 'platform.manage'],
  ['put', '/admin/course-requests', 'platform.manage'],
  ['get', '/me/team-requests', 'signed-in'],
  ['post', '/me/team-requests/:requestId/answer', 'signed-in'],
  ['post', '/courses/sample', 'courses.manage'],
  ['post', '/courses', 'courses.manage'],
  ['post', '/courses/spreadsheet/check', 'courses.manage'],
  ['post', '/courses/spreadsheet', 'courses.manage'],
  ['get', '/courses', 'courses.manage'],
  ['post', '/courses/:courseId/copy', 'courses.manage'],
  ['get', '/courses/:courseId', 'courses.manage'],
  ['patch', '/courses/:courseId', 'courses.manage'],
  ['post', '/courses/:courseId/publish', 'courses.manage'],
  ['post', '/courses/:courseId/unpublish', 'courses.manage'],
  ['delete', '/courses/:courseId', 'courses.manage'],
  ['post', '/courses/drafts', 'courses.manage'],
  // The covers are on the progress pages too.
  ['get', '/courses/:courseId/picture/make', 'courses.manage'],
  ['post', '/courses/:courseId/picture/make', 'courses.manage'],
  ['get', '/courses/:courseId/picture', { anyOf: ['courses.manage', OVER_UNITS] }],
  ['get', '/me/courses/:courseId/picture', 'signed-in'],
  ['put', '/courses/:courseId/picture', 'courses.manage'],
  ['delete', '/courses/:courseId/picture', 'courses.manage'],
  ['get', '/courses/:courseId/export', 'courses.manage'],
  ['post', '/courses/import/check', 'courses.manage'],
  ['post', '/courses/import', 'courses.manage'],
  ['post', '/courses/import/moodle', 'courses.manage'],
  ['get', '/course-backups/settings', 'platform.manage'],
  ['put', '/course-backups/settings', 'platform.manage'],
  ['get', '/course-backups', 'platform.manage'],
  // What is in a course is for who manages courses, also in a file of it.
  ['get', '/course-backups/:id/file', 'courses.manage'],
  ['delete', '/course-backups/:id', 'platform.manage'],
  ['post', '/course-backups/:id/restore', 'courses.manage'],
  ['get', '/courses/:courseId/modules', 'courses.manage'],
  ['put', '/courses/:courseId/modules', 'courses.manage'],
  ['post', '/courses/:courseId/modules/:moduleId/parts', 'courses.manage'],
  ['get', '/courses/:courseId/removed-items', 'courses.manage'],
  ['post', '/courses/:courseId/removed-items/:itemId/restore', 'courses.manage'],
  ['get', '/courses/:courseId/entries', 'courses.manage'],
  ['post', '/courses/:courseId/entries/:entryId/approve', 'courses.manage'],
  ['delete', '/courses/:courseId/entries/:entryId', 'courses.manage'],
  ['get', '/courses/:courseId/survey', 'courses.manage'],
  ['put', '/courses/:courseId/survey', 'courses.manage'],
  ['get', '/courses/:courseId/survey/questions/:questionId/texts', 'courses.manage'],
  ['get', '/me/courses/:courseId/survey', 'signed-in'],
  ['post', '/me/courses/:courseId/survey', 'signed-in'],
  ['post', '/me/courses/:courseId/survey/skip', 'signed-in'],
  ['get', '/courses/:courseId/announcements', 'courses.manage'],
  ['get', '/me/courses/:courseId/announcements', 'signed-in'],
  ['post', '/courses/:courseId/announcements', 'courses.manage'],
  ['put', '/courses/:courseId/announcements/:announcementId', 'courses.manage'],
  ['delete', '/courses/:courseId/announcements/:announcementId', 'courses.manage'],
  ['get', '/courses/:courseId/glossary', 'courses.manage'],
  ['put', '/courses/:courseId/glossary', 'courses.manage'],
  ['post', '/courses/:courseId/glossary/terms', 'courses.manage'],
  ['put', '/courses/:courseId/glossary/terms/:termId', 'courses.manage'],
  ['delete', '/courses/:courseId/glossary/terms/:termId', 'courses.manage'],
  ['post', '/courses/:courseId/glossary/terms/:termId/decline', 'courses.manage'],
  ['get', '/me/courses/:courseId/glossary', 'signed-in'],
  ['post', '/me/courses/:courseId/glossary', 'signed-in'],
  ['get', '/courses/:courseId/wiki', 'courses.manage'],
  ['post', '/courses/:courseId/wiki', 'courses.manage'],
  ['get', '/me/courses/:courseId/wiki', 'signed-in'],
  ['get', '/me/courses/:courseId/wiki/pictures/:pictureId', 'signed-in'],
  ['get', '/courses/:courseId/content', 'courses.manage'],
  ['get', '/courses/:courseId/preview/outline', 'courses.manage'],
  ['post', '/courses/:courseId/preview/items/:itemId/open', 'courses.manage'],
  ['get', '/courses/:courseId/preview/items/:itemId/page', 'courses.manage'],
  // What is written around a package, and a picture in a page that the learner reads.
  ['get', '/me/courses/:courseId/items/:itemId/pictures/:pictureId', 'signed-in'],
  ['get', '/me/courses/:courseId/items/:itemId/page', 'signed-in'],
  ['patch', '/courses/:courseId/enrolments/:userId', 'enrolments.manage'],
  ['post', '/enrolments/several/check', 'enrolments.manage'],
  ['post', '/enrolments/several', 'enrolments.manage'],
  ['put', '/courses/:courseId/enrolments/:userId', 'enrolments.manage'],
  ['delete', '/courses/:courseId/enrolments/:userId', 'enrolments.manage'],
  ['post', '/enrolments/spreadsheet/check', 'enrolments.manage'],
  ['post', '/enrolments/spreadsheet', 'enrolments.manage'],
  ['post', '/courses/:courseId/due-dates/check', 'enrolments.manage'],
  ['post', '/courses/:courseId/due-dates', 'enrolments.manage'],
  ['post', '/enrolments/list/check', 'enrolments.manage'],
  ['post', '/enrolments/list', 'enrolments.manage'],
  ['put', '/courses/:courseId/enrolments/:userId/completion', 'enrolments.manage'],
  ['delete', '/courses/:courseId/enrolments/:userId/completion', 'enrolments.manage'],
  ['put', '/courses/:courseId/enrolments/:userId/lessons/:itemId/completion', 'enrolments.manage'],
  [
    'delete',
    '/courses/:courseId/enrolments/:userId/lessons/:itemId/completion',
    'enrolments.manage',
  ],
  ['get', '/packages/status', 'courses.manage'],
  ['put', '/courses/:courseId/scorm-package', 'courses.manage'],
  ['post', '/courses/:courseId/modules/:moduleId/scorm-package', 'courses.manage'],
  ['put', '/courses/:courseId/items/:itemId/scorm-package', 'courses.manage'],
  ['put', '/courses/:courseId/cmi5-package', 'courses.manage'],
  ['post', '/courses/:courseId/modules/:moduleId/cmi5-package', 'courses.manage'],
  ['put', '/courses/:courseId/items/:itemId/cmi5-package', 'courses.manage'],
  ['get', '/me/courses', 'signed-in'],
  ['get', '/me/courses/:courseId', 'signed-in'],
  ['put', '/me/active-course', 'signed-in'],
  ['get', '/me/courses/:courseId/outline', 'signed-in'],
  ['get', '/me/lesson-search', 'signed-in'],
  ['get', '/me/notes', 'signed-in'],
  ['get', '/me/notes/:noteId', 'signed-in'],
  ['post', '/me/notes', 'signed-in'],
  ['put', '/me/notes/:noteId', 'signed-in'],
  ['delete', '/me/notes/:noteId', 'signed-in'],
  ['post', '/me/courses/:courseId/launch', 'signed-in'],
  ['post', '/me/courses/:courseId/items/:itemId/launch', 'signed-in'],
  ['post', '/me/courses/:courseId/items/:itemId/explanation', 'signed-in'],
  ['post', '/me/attempts/:attemptId/progress', 'signed-in'],
  ['post', '/me/attempts/:attemptId/complete', 'signed-in'],
  ['get', '/me/attempts/:attemptId/sessions/:dateId/calendar', 'signed-in'],
  ['get', '/me/attempts/:attemptId/sessions', 'signed-in'],
  ['put', '/me/attempts/:attemptId/sessions', 'signed-in'],
  ['get', '/me/attempts/:attemptId/question-tries', 'signed-in'],
  ['post', '/me/attempts/:attemptId/question-tries', 'signed-in'],
  ['post', '/me/attempts/:attemptId/question-tries/:tryId/answers', 'signed-in'],
  ['get', '/me/attempts/:attemptId/entries', 'signed-in'],
  ['post', '/me/attempts/:attemptId/entries', 'signed-in'],
  ['put', '/me/attempts/:attemptId/entries/:entryId', 'signed-in'],
  ['delete', '/me/attempts/:attemptId/entries/:entryId', 'signed-in'],
  ['post', '/me/attempts/:attemptId/poll', 'signed-in'],
  ['put', '/me/attempts/:attemptId/hand-in-files/:fileId', 'signed-in'],
  ['delete', '/me/attempts/:attemptId/hand-in-files/:fileId', 'signed-in'],
  ['get', '/me/attempts/:attemptId/hand-in-files/:fileId', 'signed-in'],
  ['get', '/me/attempts/:attemptId/hand-ins', 'signed-in'],
  ['post', '/me/attempts/:attemptId/hand-ins', 'signed-in'],
  ['post', '/me/attempts/:attemptId/peer-reviews', 'signed-in'],
  ['post', '/me/attempts/:attemptId/peer-reviews/:reviewId', 'signed-in'],
  ['get', '/progress/courses', OVER_UNITS],
  ['get', '/progress/courses/:courseId/learners', OVER_UNITS],
  ['get', '/progress/courses/:courseId/learners/:userId/lessons', OVER_UNITS],
  ['get', '/progress/courses/:courseId/hand-ins', OVER_UNITS],
  ['get', '/progress/courses/:courseId/hand-ins/:handInId', OVER_UNITS],
  ['get', '/progress/courses/:courseId/hand-ins/:handInId/files/:fileId', OVER_UNITS],
  [
    'post',
    '/progress/courses/:courseId/hand-ins/:handInId/review',
    changesOverUnits('progress.read'),
  ],
  [
    'post',
    '/progress/courses/:courseId/hand-ins/:handInId/peer-reviews',
    changesOverUnits('progress.read'),
  ],
  [
    'post',
    '/progress/courses/:courseId/hand-ins/:handInId/peer-reviews/:reviewId/take-away',
    changesOverUnits('progress.read'),
  ],
  ['get', '/progress/courses/:courseId/learners/export', OVER_UNITS],
  ['get', '/progress/learners/export', OVER_UNITS],
  ['get', '/progress/people/:id/courses', OVER_UNITS],
  ['get', '/progress/at-risk', OVER_UNITS],
  ['get', '/courses/:courseId/skills', 'courses.manage'],
  ['put', '/courses/:courseId/skills', 'courses.manage'],
  ['get', '/me/skills/:skillId/courses', 'signed-in'],
  ['get', '/progress/people/:id/skill-evidence', OVER_UNITS],
  ['get', '/me/skills/:skillId/plan', 'signed-in'],
  ['post', '/me/skills/:skillId/plan', 'signed-in'],
  ['get', '/progress/people/:id/skill-plans', OVER_UNITS],
  ['get', '/progress/people/:id/skill-plans/:skillId', OVER_UNITS],
  ['post', '/progress/people/:id/skill-plans/:skillId', changesOverUnits('progress.read')],
  ['get', '/progress/courses/:courseId/lessons', OVER_UNITS],
  ['get', '/progress/courses/:courseId/polls/:itemId', OVER_UNITS],
  ['get', '/progress/courses/:courseId/polls/:itemId/export', OVER_UNITS],
  ['get', '/courses/:courseId/groups', OVER_UNITS],
  ['get', '/courses/:courseId/group-people', 'enrolments.manage'],
  ['post', '/courses/:courseId/groups', 'enrolments.manage'],
  ['patch', '/courses/:courseId/groups/:groupId', 'enrolments.manage'],
  ['delete', '/courses/:courseId/groups/:groupId', 'enrolments.manage'],
  ['get', '/courses/:courseId/group-split', 'enrolments.manage'],
  ['post', '/courses/:courseId/group-split', 'enrolments.manage'],
  ['get', '/courses/:courseId/group-sets', 'courses.manage'],
  ['post', '/courses/:courseId/group-sets', 'enrolments.manage'],
  ['patch', '/courses/:courseId/group-sets/:setId', 'enrolments.manage'],
  ['delete', '/courses/:courseId/group-sets/:setId', 'enrolments.manage'],
  ['get', '/courses/:courseId/sessions', anyOf('courses.manage', OVER_UNITS)],
  ['get', '/courses/:courseId/session-dates/:dateId/people', OVER_UNITS],
  ['post', '/courses/:courseId/sessions/:itemId/dates', 'courses.manage'],
  ['put', '/courses/:courseId/session-dates/:dateId', 'courses.manage'],
  ['post', '/courses/:courseId/session-dates/:dateId/cancel', 'courses.manage'],
  [
    'post',
    '/courses/:courseId/session-dates/:dateId/attendance',
    changesOverUnits('progress.read'),
  ],
  ['get', '/progress/summary', OVER_UNITS],
  ['get', '/progress/units', OVER_UNITS],
  ['get', '/learning-events', OVER_UNITS],
  ['get', '/courses/:courseId/enrolment-rules', 'enrolments.manage'],
  ['post', '/courses/:courseId/enrolment-rules/dry-run', 'enrolments.manage'],
  ['patch', '/courses/:courseId/enrolment-rules/:ruleId', 'enrolments.manage'],
  ['post', '/courses/:courseId/enrolment-rules', 'enrolments.manage'],
  ['delete', '/courses/:courseId/enrolment-rules/:ruleId', 'enrolments.manage'],
  ['get', '/category-rules', 'enrolments.manage'],
  ['post', '/category-rules/dry-run', 'enrolments.manage'],
  ['post', '/category-rules', 'enrolments.manage'],
  ['delete', '/category-rules/:ruleId', 'enrolments.manage'],
  ['post', '/learning-paths', 'courses.manage'],
  ['get', '/learning-paths', 'courses.manage'],
  ['get', '/learning-paths/:pathId', 'courses.manage'],
  ['patch', '/learning-paths/:pathId', 'courses.manage'],
  ['delete', '/learning-paths/:pathId', 'courses.manage'],
  ['put', '/learning-paths/:pathId/courses', 'courses.manage'],
  ['get', '/learning-paths/:pathId/assignments', 'enrolments.manage'],
  ['post', '/learning-paths/:pathId/assignments', 'enrolments.manage'],
  ['patch', '/learning-paths/:pathId/assignments/:assignmentId', 'enrolments.manage'],
  ['delete', '/learning-paths/:pathId/assignments/:assignmentId', 'enrolments.manage'],
  ['get', '/me/learning-paths', 'signed-in'],
  ['get', '/me/learning-paths/:pathId', 'signed-in'],
  ['get', '/progress/learning-paths', OVER_UNITS],
  ['get', '/progress/learning-paths/:pathId', OVER_UNITS],
  ['get', '/progress/learning-paths/:pathId/learners', OVER_UNITS],
  ['get', '/courses/:courseId/certificate-settings', 'courses.manage'],
  ['put', '/courses/:courseId/certificate-settings', 'courses.manage'],
  ['get', '/courses/:courseId/grade-settings', 'courses.manage'],
  ['put', '/courses/:courseId/grade-settings', 'courses.manage'],
  ['get', '/progress/courses/:courseId/gradebook', OVER_UNITS],
  ['get', '/progress/courses/:courseId/gradebook/export', OVER_UNITS],
  ['get', '/progress/courses/:courseId/gradebook/:userId/lessons/:lessonId', OVER_UNITS],
  [
    'post',
    '/progress/courses/:courseId/gradebook/:userId/lessons/:lessonId/corrections',
    changesOverUnits('progress.read'),
  ],
  [
    'post',
    '/progress/courses/:courseId/gradebook/spreadsheet/check',
    changesOverUnits('progress.read'),
  ],
  ['post', '/progress/courses/:courseId/gradebook/spreadsheet', changesOverUnits('progress.read')],
  ['get', '/me/courses/:courseId/grades', 'signed-in'],
  ['get', '/me/courses/:courseId/certificate', 'signed-in'],
  ['post', '/me/courses/:courseId/certificate/renewal', 'signed-in'],
  ['get', '/me/prior-learning', 'signed-in'],
  ['post', '/me/prior-learning', 'signed-in'],
  ['delete', '/me/prior-learning/:priorLearningId', 'signed-in'],
  ['put', '/me/prior-learning/:priorLearningId/file', 'signed-in'],
  ['get', '/me/prior-learning/:priorLearningId/file', 'signed-in'],
  ['get', '/progress/people/:id/prior-learning/:priorLearningId/file', OVER_UNITS],
  ['get', '/progress/people/:id/prior-learning', OVER_UNITS],
  [
    'post',
    '/progress/people/:id/prior-learning/:priorLearningId/review',
    changesOverUnits('progress.read'),
  ],
  ['post', '/me/attempts/:attemptId/sessions/:dateId/join', 'signed-in'],
  ['post', '/courses/:courseId/session-dates/:dateId/join', changesOverUnits('progress.read')],
  ['get', '/admin/mail', 'platform.manage'],
  ['put', '/admin/mail', 'platform.manage'],
  ['delete', '/admin/mail', 'platform.manage'],
  ['post', '/admin/mail/test', 'platform.manage'],
  ['get', '/admin/jobs', 'platform.manage'],
  ['post', '/admin/jobs/:job/retry', 'platform.manage'],
  ['get', '/saved-reports', OVER_UNITS],
  ['get', '/saved-reports/:id', OVER_UNITS],
  ['get', '/saved-reports/:id/rows', OVER_UNITS],
  ['get', '/saved-reports/:id/export', OVER_UNITS],
  ['get', '/courses/:courseId/discussion', 'courses.manage'],
  ['put', '/courses/:courseId/discussion', 'courses.manage'],
  ['post', '/courses/:courseId/video-uploads', 'courses.manage'],
  ['get', '/courses/:courseId/video-uploads', 'courses.manage'],
  ['post', '/courses/:courseId/modules/:moduleId/video-uploads', 'courses.manage'],
  ['post', '/courses/:courseId/items/:itemId/video-uploads', 'courses.manage'],
  ['get', '/video-uploads/:uploadId', 'courses.manage'],
  ['put', '/video-uploads/:uploadId/parts/:partNumber', 'courses.manage'],
  ['post', '/video-uploads/:uploadId/complete', 'courses.manage'],
  ['delete', '/video-uploads/:uploadId', 'courses.manage'],
  ['post', '/me/attempts/:attemptId/playback', 'signed-in'],
  ['get', '/me/courses/:courseId/video-preview', 'signed-in'],
  ['get', '/me/courses/:courseId/items/:itemId/video-preview', 'signed-in'],
  ['get', '/courses/:courseId/preview/items/:itemId/video', 'courses.manage'],
  ['get', '/courses/:courseId/preview/items/:itemId/captions/:language', 'courses.manage'],
  ['get', '/me/courses/:courseId/items/:itemId/file', 'signed-in'],
];

const OURS =
  /^\/(admin\/(course-requests|mail|jobs)|category-rules|course-backups|courses|enrolments|learning-events|learning-paths|packages|saved-reports|video-uploads|me\/(active-course|catalog|courses|learning-paths|lesson-search|notes|prior-learning|skills|attempts|team-requests)|progress)(\/|$)/;
const concrete = (path: string) => path.replace(/:\w+/g, ID);

let w: World;
let declared: RouteInfo[];

beforeAll(async () => {
  w = await openWorld();
  declared = (w.server.locals.routes as RouteInfo[]).filter((route) => OURS.test(route.path));
});

afterAll(async () => {
  await w.close();
});

describe('the course, enrolment, learning path, learning, progress and mail routes', () => {
  it('are exactly these, each with this access rule', () => {
    expect(declared.map((r) => [r.method, r.path, r.access])).toEqual(EXPECTED);
  });

  it.each(EXPECTED)('%s %s asks to sign in when there is no token', async (method, path) => {
    const res = await request(w.server)[method](concrete(path));
    expect(res.status).toBe(401);
    expect(ErrorBody.parse(res.body).error.code).toBe('unauthenticated');
  });

  const needsPermission = EXPECTED.filter(([, , access]) => access !== 'signed-in');

  it.each(needsPermission)('%s %s is closed to a person with no role', async (method, path) => {
    const learner = await w.actor();
    const res = await learner.call(method, concrete(path));
    expect(res.status).toBe(403);
    expect(ErrorBody.parse(res.body).error.code).toBe('forbidden');
  });

  // Each role is tried on the routes its permissions do not cover.
  const outsiders: [Role, RouteInfo['access'][]][] = [
    ['author', ['enrolments.manage', OVER_UNITS]],
    ['manager', ['courses.manage', 'enrolments.manage']],
    ['auditor', ['courses.manage', 'enrolments.manage']],
  ];

  it.each(outsiders)('a %s is refused where the role gives no permission', async (role, closed) => {
    const person = await w.actor([role]);
    for (const [method, path, access] of EXPECTED) {
      if (closed.includes(access)) {
        const res = await person.call(method, concrete(path));
        expect([method, path, res.status]).toEqual([method, path, 403]);
      }
    }
  });

  it('are declared the same without a database, and answer 500 there', async () => {
    const app = createApp({ authenticate: signedInAs(PERSON) });
    const routes = (app.locals.routes as RouteInfo[]).filter((route) => OURS.test(route.path));
    const res = await request(app).get('/me/courses');

    expect(routes.map((r) => [r.method, r.path, r.access])).toEqual(EXPECTED);
    expect(res.status).toBe(500);
    expect(ErrorBody.parse(res.body).error.code).toBe('internal');
  });
});

describe('what a refused request says', () => {
  it('never holds the database’s words or an email', async () => {
    const admin = await w.actor(['admin']);
    const responses = await Promise.all([
      admin.call('get', `/courses/${ID}`),
      admin.call('put', `/courses/${ID}/enrolments/${ID}`),
      admin.call('post', `/me/courses/${ID}/launch`),
      admin.call('get', `/me/courses/${ID}/outline`),
      admin.call('post', `/me/courses/${ID}/items/${ID}/launch`),
      admin.call('post', `/me/attempts/${ID}/complete`),
      admin.call('get', '/courses?cursor=AAAA'),
      admin.call('post', '/courses', { title: 'T', content: { kind: 'link', url: 'x' } }),
    ]);
    for (const res of responses) {
      const text = JSON.stringify(res.body);
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
      expect(text).not.toMatch(/select|insert|update|constraint|@/i);
    }
  });
});

describe('when a query fails', () => {
  const failed = Object.assign(
    new Error('Failed query: select * from users where email = $1\nparams: owner@example.test'),
    { query: 'select * from users where email = $1', params: ['owner@example.test'] },
  );
  // Whatever is asked of it, awaiting the answer fails the way a Drizzle query does.
  const broken: unknown = new Proxy(() => undefined, {
    get: (_target, key) =>
      key === 'then' ? (_ok: unknown, fail: (err: Error) => void) => fail(failed) : broken,
    apply: () => broken,
  });

  it('answers 500 with no SQL or email in the body or the log', async () => {
    const capture = captureLogs();
    const app = createApp({
      authenticate: signedInAs(PERSON),
      db: broken as Database,
      logger: createLogger({ service: 'api', destination: capture.stream }),
    });

    const responses = await Promise.all([
      request(app).get('/me/courses'),
      request(app).post(`/me/courses/${ID}/launch`),
      request(app).get(`/me/courses/${ID}/outline`),
      request(app).post(`/me/courses/${ID}/items/${ID}/launch`),
      request(app)
        .post(`/me/attempts/${ID}/progress`)
        .send({ launchId: ID, positionSeconds: 1, watchedSeconds: 1 }),
      request(app).post(`/me/attempts/${ID}/complete`),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(500);
      expect(ErrorBody.parse(res.body).error.code).toBe('internal');
      expect(JSON.stringify(res.body)).not.toMatch(/select|users|@/i);
    }
    const logged = JSON.stringify(capture.lines());
    expect(logged).toContain('database query failed');
    expect(logged).not.toMatch(/select \*|owner@example\.test/i);
  });
});
