import { asks, mailRequests } from '../isolation/requests.js';
import { type Things } from '../isolation/things.js';
import { type Ask, isRead } from '../isolation/two-organisations.js';

export type LabelledAsk = Ask & { label: string };

/** Searches, filters and short pages: each looks for people, or counts them, in its own way. */
const NARROWED: Record<string, (things: Things) => string> = {
  'GET /people?q': () => '/people?q=South',
  'GET /people?role': () => '/people?role=none',
  'GET /people?limit': () => '/people?limit=1',
  'GET /org-units?q': () => '/org-units?q=South',
  'GET /org-units?limit': () => '/org-units?limit=1',
  'GET /org-units/:id/members?descendants': ({ unit }) =>
    `/org-units/${unit}/members?descendants=true`,
  'GET /progress/units?q': () => '/progress/units?q=South',
  'GET /progress/courses?search': () => '/progress/courses?search=South',
  'GET /progress/courses?limit': () => '/progress/courses?limit=1',
  'GET /progress/courses/:courseId/learners?status': ({ course }) =>
    `/progress/courses/${course}/learners?status=late`,
  'GET /progress/learners/export?status': () => '/progress/learners/export?status=late',
  'GET /progress/learning-paths/:pathId/learners?status': ({ path }) =>
    `/progress/learning-paths/${path}/learners?status=overdue`,
  'GET /progress/summary?days': () => '/progress/summary?days=90',
  'GET /admin/overview?days': () => '/admin/overview?days=90',
  'GET /me/lesson-search?q': () => '/me/lesson-search?q=South',
};

/** Every read of the API with a session. A new route is in it as soon as it is in `asks`. */
export const READS: LabelledAsk[] = [
  ...asks,
  ...mailRequests.map((ask) => ({ ...ask, label: ask.route })),
  ...Object.entries(NARROWED).map(([label, pathOf]) => ({
    route: label,
    label,
    with: (things: Things) => ({ path: pathOf(things) }),
  })),
].filter(isRead);
