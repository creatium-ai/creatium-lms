import { createApp } from '../../app.js';
import { shapesOf } from '../../http/route-shapes.js';
import { type RouteInfo } from '../../http/route.js';
import { type ListedCompany } from './company.js';

export { answerOf, cursorGuard, pageOf, partsOf, restOf, rowsOf, type Page } from './pages.js';

export interface List {
  /** As the app names the route. */
  route: string;
  who: 'admin' | 'learner';
  /** What its rows are in, for a list of a part of the company: an id for each one in the route. */
  of?: (company: ListedCompany) => string | readonly string[];
  /** What the list is always asked with here. */
  query?: (company: ListedCompany) => object;
  /** Other ways to ask it, each with rows. */
  filters?: readonly string[];
  /** What tells its rows apart. `id` unless said. */
  key?: string;
  rows?: 'items' | 'people' | 'targets' | 'skills';
  cursor?: 'targetCursor';
  /** Says how many rows it has. */
  counted?: 'when asked' | 'always';
  /** The largest page. 100 unless said. */
  largest?: number;
}

const course = ({ course }: ListedCompany): string => course;
const path = ({ path }: ListedCompany): string => path;
const group = ({ group }: ListedCompany): string => group;
const job = ({ job }: ListedCompany): string => job;
const unit = ({ unit }: ListedCompany): string => unit;
const inUnit = ({ unit }: ListedCompany) => ({ parentId: unit });
const learner = ({ learner }: ListedCompany): string => learner.id;

export const PAGE = { limit: 17 };

export const LISTS: readonly List[] = [
  { route: '/admin/notifications/people', who: 'admin', filters: ['search=asha'] },
  { route: '/admin/notifications', who: 'admin', filters: ['search=asha'] },
  {
    route: '/audit-events',
    counted: 'when asked',
    who: 'admin',
    filters: ['action=person.created', 'actorType=person&to=2026-02-01T00:00:00Z'],
  },
  {
    route: '/courses',
    counted: 'when asked',
    who: 'admin',
    filters: ['search=asha', 'search=आशा', 'published=true&kind=link', 'single=true&category='],
  },
  { route: '/courses/:courseId/announcements', who: 'admin', of: course },
  { route: '/category-rules', who: 'admin' },
  { route: '/courses/:courseId/enrolment-rules', who: 'admin', of: course },
  { route: '/courses/:courseId/group-people', who: 'admin', of: course },
  {
    route: '/courses/:courseId/entries',
    who: 'admin',
    of: ({ entries }) => entries.course,
    filters: ['search=zoe'],
  },
  {
    route: '/me/attempts/:attemptId/entries',
    who: 'learner',
    of: ({ entries }) => entries.attempt,
    filters: ['search=zoe'],
  },
  {
    route: '/courses/:courseId/removed-items',
    who: 'admin',
    of: ({ removedItemsCourse }) => removedItemsCourse,
  },
  {
    route: '/courses/:courseId/session-dates/:dateId/people',
    who: 'admin',
    of: ({ session }) => session,
    key: 'signUpId',
  },
  {
    route: '/courses/:courseId/survey/questions/:questionId/texts',
    who: 'admin',
    of: ({ course, question }) => [course, question],
    key: 'text',
  },
  { route: '/badges/:id/people', counted: 'always', who: 'admin', of: ({ badge }) => badge },
  {
    route: '/company-policies/:id/people',
    counted: 'always',
    who: 'admin',
    of: ({ policy }) => policy,
    filters: ['accepted=no', 'accepted=yes'],
  },
  { route: '/course-backups', who: 'admin', filters: ['search=zoe'] },
  { route: '/deleted-courses', who: 'admin', filters: ['search=zoe'] },
  {
    route: '/groups',
    counted: 'when asked',
    who: 'admin',
    filters: ['q=asha', 'q=अनिता', 'source=manual'],
  },
  {
    route: '/groups/:id/members',
    counted: 'when asked',
    who: 'admin',
    of: group,
    filters: ['q=asha', 'q=someone'],
  },
  { route: '/job-roles', who: 'admin' },
  { route: '/job-roles/:id', who: 'admin', of: job, rows: 'people' },
  {
    route: '/job-roles/:id',
    who: 'admin',
    of: job,
    rows: 'targets',
    key: 'skillId',
    cursor: 'targetCursor',
  },
  { route: '/learning-events', who: 'admin', filters: ['kind=started'] },
  { route: '/learning-paths', who: 'admin', filters: ['search=emile'] },
  { route: '/learning-paths/:pathId/assignments', who: 'admin', of: path },
  {
    route: '/library-items',
    counted: 'always',
    who: 'admin',
    filters: ['search=asha', 'kind=link', 'archived=false&search=quoted'],
  },
  {
    route: '/questions',
    counted: 'always',
    who: 'admin',
    filters: ['search=asha', 'category=safety'],
  },
  // Whoever asks is in none of them: the learner here is in every course.
  { route: '/me/catalog', who: 'admin' },
  { route: '/me/courses', who: 'learner', key: 'enrolmentId' },
  { route: '/me/courses/:courseId/announcements', who: 'learner', of: course },
  { route: '/me/learning-paths', who: 'learner' },
  { route: '/me/messages', who: 'learner' },
  { route: '/me/messages/:id', who: 'learner', of: ({ conversation }) => conversation },
  { route: '/me/community', who: 'learner', filters: ['search=asha'] },
  { route: '/me/community/:id', who: 'learner', of: ({ post }) => post },
  { route: '/me/notifications', who: 'learner', filters: ['search=asha'] },
  {
    route: '/me/lesson-search',
    who: 'learner',
    query: () => ({ q: 'practice' }),
    key: 'courseId',
    largest: 50,
  },
  { route: '/org-units', who: 'admin', query: inUnit },
  {
    route: '/org-units/:id/members',
    who: 'admin',
    of: unit,
    filters: ['q=zoe', 'descendants=true'],
  },
  { route: '/org-units/:id/roles', who: 'admin', of: unit },
  {
    route: '/people',
    who: 'admin',
    filters: ['q=zoe', 'q=someone', 'status=invited', 'role=any_manager'],
  },
  { route: '/people/:id/groups', who: 'admin', of: learner },
  { route: '/people/:id/job-title', who: 'admin', of: learner, rows: 'skills', key: 'skillId' },
  {
    route: '/progress/courses',
    who: 'admin',
    filters: ['search=asha', 'single=true&published=true'],
  },
  {
    route: '/progress/courses/:courseId/gradebook',
    who: 'admin',
    of: course,
    key: 'enrolmentId',
    filters: ['search=someone'],
  },
  {
    route: '/progress/courses/:courseId/hand-ins',
    who: 'admin',
    of: ({ assignmentsCourse }) => assignmentsCourse,
  },
  {
    route: '/progress/courses/:courseId/learners',
    who: 'admin',
    of: course,
    key: 'enrolmentId',
    filters: ['status=not_finished', 'status=finished', 'status=late'],
  },
  { route: '/progress/learning-paths', who: 'admin' },
  {
    route: '/progress/learning-paths/:pathId/learners',
    who: 'admin',
    of: path,
    key: 'userId',
    filters: ['status=overdue'],
  },
  { route: '/progress/people/:id/courses', who: 'admin', of: learner, key: 'enrolmentId' },
  { route: '/progress/at-risk', who: 'admin', key: 'enrolmentId' },
  { route: '/progress/units', who: 'admin', query: inUnit },
  { route: '/assessment-skills', who: 'admin' },
  {
    route: '/saved-reports/:id/rows',
    who: 'admin',
    of: ({ report }) => report,
    key: 'enrolmentId',
  },
  { route: '/skills', who: 'admin' },
];

/** A route can page more than one list. Each has its own cursor. */
export const listName = ({ route, cursor }: List): string =>
  cursor ? `${route}?${cursor}` : route;

export const pagedRoutes = (): string[] =>
  (createApp().locals.routes as RouteInfo[])
    .filter((route) => route.method === 'get')
    .flatMap((route) => {
      const query = shapesOf(route)?.query as { shape?: object } | undefined;
      return Object.getOwnPropertyNames(query?.shape ?? {})
        .filter((key) => key === 'cursor' || key.endsWith('Cursor'))
        .map((key) => (key === 'cursor' ? route.path : `${route.path}?${key}`));
    })
    .sort();
