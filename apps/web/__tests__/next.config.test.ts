import { expect, it } from 'vitest';
import config from '../next.config.mjs';

it('answers for an uploaded video beside the other learner addresses', async () => {
  expect(await config.rewrites?.()).toContainEqual({
    source: '/learner-api/media/videos/:token',
    destination: '/api/media/videos/:token',
  });
});

it.each(['courses/:courseId', 'courses/:courseId/items/:itemId'])(
  'answers for the still picture of %s',
  async (of) => {
    expect(await config.rewrites?.()).toContainEqual({
      source: `/learner-api/media/${of}/preview`,
      destination: `/api/media/${of}/preview`,
    });
  },
);

it.each([
  [
    '/learner-api/me/courses/:courseId/items/:itemId/file',
    '/api/media/courses/:courseId/items/:itemId/file',
  ],
  ['/admin-api/lesson-files/:fileId/file', '/api/media/lesson-files/:fileId'],
])('answers for the file of a lesson at %s', async (source, destination) => {
  expect(await config.rewrites?.()).toContainEqual({ source, destination });
});

it.each([
  ['the learning paths', '/admin/courses/paths/:path*', '/admin/courses'],
  ['their reports', '/admin/analytics/paths/:path*', '/admin/analytics'],
  ['a course from a tool', '/admin/courses/new/tool', '/admin/courses/library/tool'],
])('leads on from the old address of %s', async (_, source, destination) => {
  const redirects = await config.redirects?.();
  expect(redirects).toContainEqual({ source, destination, permanent: false });
});

it('keeps only the front page files that exist', async () => {
  const kept = ((await config.headers?.()) ?? []).filter(({ headers }) =>
    headers.some(({ key }) => key === 'Cache-Control'),
  );
  expect(kept.map(({ source }) => source)).toContain('/assets/site/img/dusk.webp');
  expect(kept.filter(({ source }) => /[:*(]/.test(source))).toEqual([]);
});

async function onEveryPage() {
  const rules = (await config.headers?.()) ?? [];
  return rules.find((rule) => rule.source === '/:path*')?.headers;
}

it('tells other sites nothing about the page a request came from', async () => {
  expect(await onEveryPage()).toContainEqual({ key: 'Referrer-Policy', value: 'same-origin' });
});

it('tells no site at all about the address of a calendar, which is a key', async () => {
  const rules = (await config.headers?.()) ?? [];
  const calendar = rules.findIndex(({ source }) => source === '/learner-api/calendar/:file');
  // The last rule that fits an address wins.
  expect(calendar).toBeGreaterThan(rules.findIndex(({ source }) => source === '/:path*'));
  expect(rules[calendar]?.headers).toEqual([{ key: 'Referrer-Policy', value: 'no-referrer' }]);
});

it('tells search engines and other sites nothing about the public page of a badge', async () => {
  const rules = (await config.headers?.()) ?? [];
  const badges = rules.findIndex(({ source }) => source === '/public/:path*');
  expect(badges).toBeGreaterThan(rules.findIndex(({ source }) => source === '/:path*'));
  expect(rules[badges]?.headers).toEqual([
    { key: 'Referrer-Policy', value: 'no-referrer' },
    { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
  ]);
});

it('lets a course in a frame save as it unloads', async () => {
  expect(await onEveryPage()).toContainEqual({ key: 'Permissions-Policy', value: 'unload=*' });
});
