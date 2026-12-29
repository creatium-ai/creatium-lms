import { unstable_doesMiddlewareMatch as doesProxyMatch } from 'next/experimental/testing/server';
import { expect, it } from 'vitest';
import { config } from '../proxy';

const renews = (url: string) => doesProxyMatch({ config, nextConfig: {}, url });

it.each([
  '/',
  '/courses/1',
  '/assets/unknown',
  '/learner-api/me/courses/1/launch',
  '/admin-api/lesson-files/1/file',
])('renews for %s', (url) => {
  expect(renews(url)).toBe(true);
});

it.each([
  '/learner-api/media/videos/a-token',
  // The body of an upload would be kept in memory on its way through.
  '/admin-api/lesson-files',
  '/learner-api/calendar/a-key.ics',
  '/auth/sign-in',
  '/health',
  '/_next/static/a.js',
  '/assets/site/missing.svg',
])('leaves %s alone', (url) => {
  expect(renews(url)).toBe(false);
});
