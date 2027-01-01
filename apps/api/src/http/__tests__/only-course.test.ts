import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { type Principal } from '../../auth/principal.js';
import { keepToCourse } from '../only-course.js';
import { type RouteInfo } from '../route.js';

const COURSE = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const person: Principal = {
  id: 'p',
  organisationId: 'o',
  email: 'p@from-other-lms.invalid',
  displayName: null,
  roles: [],
  permissions: [],
};
const visitor = { ...person, onlyCourse: COURSE };
const routes = createApp().locals.routes as RouteInfo[];
const opens = (who: Principal, route: RouteInfo, courseId?: string): boolean => {
  try {
    keepToCourse(who, route, courseId === undefined ? {} : { courseId });
    return true;
  } catch {
    return false;
  }
};

describe('somebody who came from another LMS', () => {
  it('reaches nothing of another course', () => {
    const open = routes.filter(({ path }) => path.includes(':courseId'));
    expect(open.length).toBeGreaterThan(20);
    for (const route of open.filter(({ access }) => access !== 'public')) {
      expect(opens(visitor, route, OTHER), `${route.method} ${route.path}`).toBe(false);
    }
  });

  it('reaches their own course', () => {
    const route = { method: 'get', path: '/me/courses/:courseId/outline', access: 'signed-in' };
    expect(opens(visitor, route as RouteInfo, COURSE)).toBe(true);
    expect(opens(visitor, route as RouteInfo, COURSE.toUpperCase())).toBe(true);
  });

  // Adding a route here lets people of another LMS call it, so it is on purpose.
  it('reaches nothing else but what a course page asks for', () => {
    const open = routes
      .filter(({ path, access }) => access !== 'public' && !path.includes(':courseId'))
      .filter((route) => opens(visitor, route))
      .map(({ method, path }) => `${method} ${path}`);
    expect(open.sort()).toEqual([
      'delete /me/attempts/:attemptId/entries/:entryId',
      'delete /me/attempts/:attemptId/hand-in-files/:fileId',
      'get /me',
      'get /me/attempts/:attemptId/entries',
      'get /me/attempts/:attemptId/hand-in-files/:fileId',
      'get /me/attempts/:attemptId/hand-ins',
      'get /me/attempts/:attemptId/question-tries',
      'get /me/attempts/:attemptId/sessions',
      'get /me/attempts/:attemptId/sessions/:dateId/calendar',
      'get /me/brand',
      'get /me/brand/background',
      'get /me/brand/icon',
      'get /me/brand/logo',
      'get /me/certificates/:certificateId/download',
      'get /me/company-policies/:id',
      'get /me/company-policies/open',
      'get /me/videos/:videoId/captions/:language',
      'post /me/attempts/:attemptId/complete',
      'post /me/attempts/:attemptId/entries',
      'post /me/attempts/:attemptId/hand-ins',
      'post /me/attempts/:attemptId/peer-reviews',
      'post /me/attempts/:attemptId/peer-reviews/:reviewId',
      'post /me/attempts/:attemptId/playback',
      'post /me/attempts/:attemptId/poll',
      'post /me/attempts/:attemptId/progress',
      'post /me/attempts/:attemptId/question-tries',
      'post /me/attempts/:attemptId/question-tries/:tryId/answers',
      'post /me/company-policies/:id/accept',
      'put /me/attempts/:attemptId/entries/:entryId',
      'put /me/attempts/:attemptId/hand-in-files/:fileId',
      'put /me/attempts/:attemptId/sessions',
    ]);
  });

  // These are there only on a server that keeps fonts, or has meetings, drives or practice.
  it.each([
    { method: 'get', path: '/me/brand/fonts/:slot' },
    { method: 'post', path: '/me/launches/:launchId/result' },
    { method: 'post', path: '/me/attempts/:attemptId/sessions/:dateId/join' },
    { method: 'post', path: '/me/attempts/:attemptId/hand-in-files/:fileId/copy' },
  ])('reaches $method $path where a server has it', (route) => {
    expect(opens(visitor, { ...route, access: 'signed-in' } as RouteInfo)).toBe(true);
  });

  it.each(['/me/connectors', '/me/launches', '/me/brand/fonts'])('does not reach %s', (path) => {
    const route = { method: 'get', path, access: 'signed-in' };
    expect(opens(visitor, route as RouteInfo)).toBe(false);
  });

  it('is not anybody else: a person of this LMS is not kept to a course', () => {
    for (const route of routes) {
      expect(opens(person, route, OTHER)).toBe(true);
    }
  });
});
