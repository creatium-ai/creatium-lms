import type { NextRequest, NextResponse } from 'next/server';

/** What search engines may keep: the front page, and what tells them about it. */
const OPEN_PATHS: ReadonlySet<string> = new Set(['/', '/robots.txt', '/sitemap.xml']);

/** On an LMS with a front page, search engines are told to leave out every other page. */
export function hideFromSearch(request: NextRequest, response: NextResponse): NextResponse {
  if (process.env.LMS_FRONT_PAGE === 'true' && !OPEN_PATHS.has(request.nextUrl.pathname)) {
    response.headers.set('X-Robots-Tag', 'noindex');
  }
  return response;
}
