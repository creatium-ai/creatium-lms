import 'server-only';
import { cutText, PeopleQuery } from '@open-lms/contracts';
import type { ApiResult } from '../../_api/admin-call';
import { fetchCourses } from '../../_api/courses';
import { fetchGroups } from '../../_api/groups';
import { fetchLibrary } from '../../_api/library';
import type { Me } from '../../_api/me';
import { searchNotifications } from '../../_api/notifications';
import { fetchUnits } from '../../_api/org-units';
import { fetchPeople } from '../../_api/people';
import { libraryLabel } from '../(shell)/courses/_library/copy';
import { LIBRARY_PATH } from '../(shell)/courses/_library/library-state';
import { toLibraryCard } from '../(shell)/courses/_library/load';
import { coursePath } from '../(shell)/courses/_course/model';
import { COURSES_PATH } from '../(shell)/courses/_list/list-state';
import { unitHref } from '../(shell)/organisation/_actions/rules';
import { memberCount } from '../(shell)/people/groups/_copy/groups';
import { GROUPS_PATH } from '../(shell)/people/groups/_list/list-state';
import { PEOPLE_PATH } from '../(shell)/people/_list/list-state';
import { seesEveryone } from '../(shell)/people/_sections/scope';
import { path as NOTIFICATIONS_PATH } from '../(shell)/settings/notifications/copy';
import { canOpen } from '../_menu/access';
import { entryByKey } from '../_menu/menu';
import { MAX_SEARCH, MIN_SEARCH, MOST_HITS, type Hit, type HitGroup, type HitKind } from './types';

type Page<T> = ApiResult<{ items: readonly T[]; nextCursor: string | null }>;

/** The first matches of one list. Null where the API says this person may not read it. */
async function group<T>(
  kind: HitKind,
  more: string | null,
  asked: Promise<Page<T>>,
  toHit: (item: T) => Hit,
): Promise<HitGroup | null> {
  const answer = await asked;
  if (!answer.ok) {
    return answer.kind === 'forbidden' ? null : { kind, hits: [], more: null, failed: true };
  }
  const { items, nextCursor } = answer.data;
  const isAll = nextCursor === null && items.length <= MOST_HITS;
  return { kind, hits: items.slice(0, MOST_HITS).map(toHit), more: isAll ? null : more };
}

const query = (name: 'q' | 'search', text: string): string =>
  new URLSearchParams({ [name]: text, limit: String(MOST_HITS) }).toString();
const listOf = (path: string, text: string): string =>
  `${path}?${new URLSearchParams({ q: text }).toString()}`;
const noteOf = (...parts: (string | null | false)[]): { note?: string } => {
  const note = parts.filter(Boolean).join(', ');
  return note === '' ? {} : { note };
};

const courses = (text: string) =>
  group('courses', listOf(COURSES_PATH, text), fetchCourses(query('search', text)), (course) => ({
    id: course.id,
    title: course.title,
    ...noteOf(!course.published && 'Draft', course.category),
    href: coursePath(course.id),
  }));

const people = (text: string) =>
  group('people', listOf(PEOPLE_PATH, text), fetchPeople(query('q', text)), (person) => ({
    id: person.id,
    title: person.displayName?.trim() || person.email,
    ...noteOf(person.displayName?.trim() ? person.email : null),
    href: `${PEOPLE_PATH}/${person.id}`,
  }));

const groups = (text: string) =>
  group('groups', listOf(GROUPS_PATH, text), fetchGroups(query('q', text)), (found) => ({
    id: found.id,
    title: found.name,
    note: memberCount(found.memberCount),
    href: `${GROUPS_PATH}/${found.id}`,
  }));

const teams = (text: string) =>
  group('teams', null, fetchUnits({ q: text, limit: MOST_HITS }), (unit) => ({
    id: unit.id,
    title: unit.name,
    ...noteOf(unit.path.map((step) => step.name).join(' / ')),
    href: unitHref(unit.id),
  }));

/** The library shows the item among those of its name, and opens what there is to change. */
const itemHref = (id: string, title: string): string =>
  `${LIBRARY_PATH}?${new URLSearchParams({ q: cutText(title, MAX_SEARCH), open: id }).toString()}`;

type LibraryPage = Awaited<ReturnType<typeof fetchLibrary>>;
const LIBRARY_PAGE = 50;
/** So many pages are read at most. Whatever is beyond them is in the full list. */
const LIBRARY_PAGES = 4;

/**
 * An uploaded video is a course of its own, so it is found with the courses. It is in the library
 * too, newest first like the rest, so newer videos must not hide what is older.
 */
async function libraryItems(text: string): Promise<LibraryPage> {
  const asked = new URLSearchParams({ search: text, limit: String(LIBRARY_PAGE) });
  const items: Extract<LibraryPage, { ok: true }>['data']['items'] = [];
  for (let page = 1; ; page += 1) {
    const answer = await fetchLibrary(asked.toString());
    if (!answer.ok) {
      return answer;
    }
    items.push(...answer.data.items.filter(({ courseId }) => courseId === undefined));
    const { nextCursor } = answer.data;
    if (nextCursor === null || items.length > MOST_HITS || page === LIBRARY_PAGES) {
      return { ok: true, data: { ...answer.data, items } };
    }
    asked.set('cursor', nextCursor);
  }
}

const library = (text: string) =>
  group('library', listOf(LIBRARY_PATH, text), libraryItems(text), (item) => ({
    id: item.id,
    title: item.title,
    note: libraryLabel(toLibraryCard(item)),
    href: itemHref(item.id, item.title),
  }));

const notifications = (text: string) =>
  group('notifications', null, searchNotifications(text, MOST_HITS), (sent) => ({
    id: sent.id,
    title: sent.title,
    ...noteOf(sent.state === 'scheduled' && 'Scheduled', sent.audience.name),
    href: `${NOTIFICATIONS_PATH}?open=${sent.id}`,
  }));

interface Source {
  /** The page whose list it is: who may open that page may search it. */
  page: string;
  find: (text: string) => Promise<HitGroup | null>;
  /** What the page asks for on top. */
  mayOpen?: (me: Me) => boolean;
}

const SOURCES: readonly Source[] = [
  { page: 'courses', find: courses },
  { page: 'people', find: people },
  // The API reads groups across the organization only.
  { page: 'people', find: groups, mayOpen: seesEveryone },
  { page: 'organisation', find: teams },
  { page: 'library', find: library },
  { page: 'notifications', find: notifications },
];

const Text = PeopleQuery.shape.q.unwrap();

/**
 * The first matches in every list this person may open. Each list is asked as its own page asks
 * it, so the company, the teams and the order are the ones of that page.
 */
export async function findEverywhere(me: Me, text: unknown): Promise<HitGroup[]> {
  const typed = Text.safeParse(text);
  if (!typed.success || typed.data.length < MIN_SEARCH) {
    return [];
  }
  const open = SOURCES.filter(
    ({ page, mayOpen }) => canOpen(me, entryByKey(page)) && (mayOpen?.(me) ?? true),
  );
  const found = await Promise.all(open.map(({ find }) => find(typed.data)));
  return found.filter((one): one is HitGroup => one !== null);
}
