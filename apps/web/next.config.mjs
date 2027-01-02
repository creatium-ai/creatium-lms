import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const siteFiles = (folder) =>
  readdirSync(join(import.meta.dirname, 'public/assets/site', folder)).map(
    (file) => `/assets/site/${folder}/${file}`,
  );

/** @type {import('next').NextConfig} */
export default {
  output: 'standalone',
  // `next dev` prints what a server action is given, and one of them is given an API key.
  // It prints every address too, and that of a calendar is a key.
  logging: {
    serverFunctions: false,
    incomingRequests: { ignore: [/^\/learner-api\/calendar\//] },
  },
  transpilePackages: ['@open-lms/ui', '@open-lms/maker-ui'],
  // The text of the front page is read when it is asked for.
  outputFileTracingIncludes: {
    '/': ['./app/_site/landing.html'],
    '/docs/[[...guide]]': ['./app/_site/docs/**/*.{md,html}'],
    '/*.txt': ['./app/_site/docs/**/*.md'],
  },
  // Links from before this page moved to the course it is about.
  redirects: async () => [
    {
      source: '/admin/settings/ai/:id',
      destination: '/admin/courses/:id/may-read',
      permanent: false,
    },
    // Learning paths have no pages: a course is the one thing people are given.
    { source: '/admin/courses/paths/:path*', destination: '/admin/courses', permanent: false },
    // Whoever only reads progress may not open the courses, so this goes to what they may.
    { source: '/admin/analytics/paths/:path*', destination: '/admin/analytics', permanent: false },
    {
      source: '/admin/courses/new/tool',
      destination: '/admin/courses/library/tool',
      permanent: false,
    },
  ],
  // Kept beside the other addresses of their area; only a pages/api handler can give a part its length.
  rewrites: async () => [
    {
      source: '/learner-api/media/videos/:token',
      destination: '/api/media/videos/:token',
    },
    {
      source: '/learner-api/media/courses/:courseId/preview',
      destination: '/api/media/courses/:courseId/preview',
    },
    {
      source: '/learner-api/courses/:courseId/preview/items/:itemId/video',
      destination: '/api/media/courses/:courseId/items/:itemId',
    },
    {
      source: '/learner-api/media/courses/:courseId/items/:itemId/preview',
      destination: '/api/media/courses/:courseId/items/:itemId/preview',
    },
    {
      source: '/learner-api/me/courses/:courseId/items/:itemId/file',
      destination: '/api/media/courses/:courseId/items/:itemId/file',
    },
    {
      source: '/admin-api/lesson-files/:fileId/file',
      destination: '/api/media/lesson-files/:fileId',
    },
  ],
  // A course can link to or play from another site; that site is never told which page sent it.
  // Many courses save their last work only as they unload, which Chrome blocks unless this page, the
  // frame and the content all allow it. The first page of a visit counts, so every page says it.
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'Referrer-Policy', value: 'same-origin' },
        { key: 'Permissions-Policy', value: 'unload=*' },
      ],
    },
    // This address is a key. The rule stands here because the one above wins over the route's own.
    {
      source: '/learner-api/calendar/:file',
      headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
    },
    // A badge its owner made public. Whoever has the address sees it, and nobody finds it.
    {
      source: '/public/:path*',
      headers: [
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
      ],
    },
    // No other site may show the app in a frame. The bare address has its own, stricter policy.
    {
      source: '/:path+',
      headers: [
        { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
      ],
    },
    // File by file: a rule for the whole folder would also keep the 404 of a missing file for a week.
    ...['img', 'fonts'].flatMap(siteFiles).map((source) => ({
      source,
      headers: [{ key: 'Cache-Control', value: 'public, max-age=604800' }],
    })),
  ],
};
