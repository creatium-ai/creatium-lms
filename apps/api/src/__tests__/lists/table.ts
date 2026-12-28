import { type Response } from 'supertest';
import { createApp } from '../../app.js';
import { shapesOf } from '../../http/route-shapes.js';
import { type RouteInfo } from '../../http/route.js';
import { type Actor } from '../world.js';
import { type ListedCompany } from './company.js';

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
  /** Says how many rows it has. */
  counted?: 'when asked' | 'always';
  /** The largest page. 100 unless said. */
  largest?: number;
}

const course = ({ course }: ListedCompany): string => course;
const path = ({ path }: ListedCompany): string => path;
const group = ({ group }: ListedCompany): string => group;
const unit = ({ unit }: ListedCompany): string => unit;
const inUnit = ({ unit }: ListedCompany) => ({ parentId: unit });
const learner = ({ learner }: ListedCompany): string => learner.id;

export const LISTS: readonly List[] = [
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
  { route: '/courses/:courseId/enrolment-rules', who: 'admin', of: course },
  {
    route: '/courses/:courseId/removed-items',
    who: 'admin',
    of: ({ removedItemsCourse }) => removedItemsCourse,
  },
  {
    route: '/courses/:courseId/survey/questions/:questionId/texts',
    who: 'admin',
    of: ({ course, question }) => [course, question],
    key: 'text',
  },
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
  { route: '/learning-paths', who: 'admin', filters: ['search=emile'] },
  { route: '/learning-paths/:pathId/assignments', who: 'admin', of: path },
  {
    route: '/library-items',
    counted: 'always',
    who: 'admin',
    filters: ['search=asha', 'kind=link', 'archived=false&search=quoted'],
  },
  { route: '/me/courses', who: 'learner', key: 'enrolmentId' },
  { route: '/me/learning-paths', who: 'learner' },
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
  {
    route: '/progress/courses',
    who: 'admin',
    filters: ['search=asha', 'single=true&published=true'],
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
  { route: '/progress/units', who: 'admin', query: inUnit },
  { route: '/skills', who: 'admin' },
];

/** Every list the app gives a page at a time, from its own routes. */
export const pagedRoutes = (): string[] =>
  (createApp().locals.routes as RouteInfo[])
    .filter((route) => route.method === 'get' && takesCursor(shapesOf(route)?.query))
    .map((route) => route.path)
    .sort();

const takesCursor = (query: unknown): boolean =>
  Object.hasOwn((query as { shape?: object } | undefined)?.shape ?? {}, 'cursor');

export interface Page {
  ids: string[];
  next: string | null;
  total?: number;
}

/** The ids of what a list is of. None for one of the whole company. */
export const partsOf = (company: ListedCompany, { of }: List): string[] =>
  [of?.(company) ?? []].flat();

function addressOf(company: ListedCompany, list: List): string {
  const ids = partsOf(company, list);
  return list.route.replace(/:\w+/g, () => ids.shift() ?? '');
}

export async function answerOf(company: ListedCompany, list: List, asked: object, as?: Actor) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries({ ...list.query?.(company), ...asked })) {
    if (value !== null && value !== undefined) {
      query.set(name, String(value));
    }
  }
  const caller = as ?? company[list.who];
  return caller.call('get', `${addressOf(company, list)}?${query}`);
}

/** The rows of an answer. One that is a refusal has none. */
export const rowsOf = ({ key = 'id' }: List, { body }: Response): string[] =>
  ((body as { items?: Record<string, string>[] }).items ?? []).map((item) => item[key]);

export async function pageOf(company: ListedCompany, list: List, asked: object): Promise<Page> {
  const res = await answerOf(company, list, asked);
  if (res.status !== 200) {
    throw new Error(`${list.route} answered ${res.status}: ${JSON.stringify(res.body)}`);
  }
  const { nextCursor, total } = res.body as { nextCursor: string | null; total?: number };
  return { ids: rowsOf(list, res), next: nextCursor, total };
}

export function cursorGuard({ route }: List) {
  const seen = new Set<string>();
  return (cursor: string | null) => {
    if (cursor === null) {
      return;
    }
    if (seen.has(cursor)) {
      throw new Error(`${route} gave the cursor "${cursor}" a second time`);
    }
    seen.add(cursor);
  };
}

/** Every row from a cursor on, a page at a time. */
export async function restOf(
  company: ListedCompany,
  list: List,
  asked: object,
  from: string | null = null,
): Promise<string[]> {
  const ids: string[] = [];
  const check = cursorGuard(list);
  let cursor = from;
  do {
    check(cursor);
    const page = await pageOf(company, list, { ...asked, cursor });
    ids.push(...page.ids);
    cursor = page.next;
  } while (cursor !== null);
  return ids;
}
