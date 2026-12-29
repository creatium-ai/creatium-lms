import type { NextRequest } from 'next/server';
import { renewSession } from './app/_auth/renew';
import { markPageLms } from './app/_lms/page-param';
import { inSmallLetters } from './app/_lms/small-letters';
import { hideFromSearch } from './app/_site/indexing';
import { markAdminHome } from './app/admin/_guard/admin-home-request';

/** Keeps a signed-in person signed in while they use the app (see app/_auth/renew.ts). */
export async function proxy(request: NextRequest) {
  markAdminHome(request);
  markPageLms(request);
  return hideFromSearch(request, inSmallLetters(request) ?? (await renewSession(request)));
}

// Not for static files, the health check, or the sign-in routes, which set the cookies themselves.
// Nor for the routes that pass a file on: with a proxy in front, Next.js reads a request's body
// before the route does and cuts it off at 10 MB. They renew the session with `streamToken`.
// Nor for a video being watched, asked for in many parts, or the file a calendar app reads: their
// addresses are enough without a sign-in.
export const config = {
  matcher: [
    '/((?!_next/|assets/site/|health$|auth/|learner-api/(?:media|calendar)/|admin-api/lesson-files$|admin-api/.*/(?:parts|package)/|admin-api/courses/from-file$).*)',
  ],
};
