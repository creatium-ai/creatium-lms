import { CourseKind, CourseListQuery } from '@open-lms/contracts';
import { z } from 'zod';
import {
  firstPage,
  numberEntries,
  readNumbers,
  type Numbered,
  type PageSize,
} from '../../../_list/page-numbers';

export const COURSES_PATH = '/admin/courses';
export const ADD_PATH = `${COURSES_PATH}/new`;
/** Many new courses from one file. */
export const SPREADSHEET_PATH = `${ADD_PATH}/from-spreadsheet`;
/** Many people and their courses from one file. */
export const ASSIGN_PATH = `${COURSES_PATH}/assign`;
export const ENROLMENT_LIST_PATH = `${ASSIGN_PATH}/list`;
/** The categories that are assigned as a whole, with the question about one of them open. */
export const assignCategoryPath = (category: string): string =>
  `${COURSES_PATH}/categories?${new URLSearchParams({ category })}`;
/** One new course from the file of another. */
export const FROM_FILE_PATH = `${ADD_PATH}/from-file`;
/** One new course from the backup of one in Moodle. */
export const FROM_MOODLE_PATH = `${ADD_PATH}/from-moodle`;
/** The courses that open one thing of their own. They are no part of the list of courses. */
export const OWN_PATH = `${COURSES_PATH}/library/own`;
export const PROGRESS_PATH = '/admin/analytics';
/** Fewer to start with than in lists of plain rows: each card has a picture. */
const USUAL_SIZE: PageSize = 25;

const Status = z.enum(['published', 'draft']);
export type CourseStatusFilter = z.infer<typeof Status>;

const View = z.enum(['cards', 'list']);
export type CoursesLook = z.infer<typeof View>;

/** Everything that decides which courses the list shows. It lives in the address. */
export interface ListState extends Numbered {
  q: string | null;
  status: CourseStatusFilter | null;
  type: CourseKind | null;
  /** Empty for the courses that have none. */
  category: string | null;
  /** Drawn as cards with pictures, or as rows. */
  look: CoursesLook;
}

export type AddressParams = Readonly<Record<string, string | string[] | undefined>>;

interface Shape<T> {
  safeParse: (value: unknown) => { success: true; data: T | undefined } | { success: false };
}

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

// Anything the API would refuse is dropped, so a mistyped address still shows a list.
function read<T>(shape: Shape<T>, raw: string | string[] | undefined): T | null {
  const parsed = shape.safeParse(first(raw));
  return parsed.success ? (parsed.data ?? null) : null;
}

const { search, cursor, category } = CourseListQuery.shape;

/** The address asks for a search the API would refuse, so the list shows every course instead. */
export function searchRefused(params: AddressParams): boolean {
  const raw = first(params.q)?.trim() ?? '';
  return raw !== '' && read(search, params.q) === null;
}

// The report has no pictures of its own to show, so it starts as rows.
const usualLook = (base: string): CoursesLook => (base === PROGRESS_PATH ? 'list' : 'cards');

export function parseListState(params: AddressParams, base: string = COURSES_PATH): ListState {
  const after = read(cursor, params.after);
  return {
    q: read(search, params.q),
    status: read(Status, params.status),
    // A course made of modules has no type.
    type: base === COURSES_PATH ? null : read(CourseKind, params.type),
    category: read(category, params.category),
    after,
    ...readNumbers(params, after, USUAL_SIZE),
    look: read(View, params.view) ?? usualLook(base),
  };
}

const keep = (all: [string, string | null][]): [string, string][] =>
  all.filter((entry): entry is [string, string] => entry[1] !== null);

/** The address of the list in this state. The progress report lists courses at its own `base`. */
export function listHref(state: ListState, base: string = COURSES_PATH): string {
  const query = new URLSearchParams(
    keep([
      ['q', state.q],
      ['status', state.status],
      ['type', state.type],
      ['category', state.category],
      ['after', state.after],
      ...numberEntries(state, USUAL_SIZE),
      ['view', state.look === usualLook(base) ? null : state.look],
    ]),
  ).toString();
  return query === '' ? base : `${base}?${query}`;
}

/** The courses that open one thing of their own, with only this search on. */
export const ownHref = (q: string | null): string =>
  listHref({ ...parseListState({}, OWN_PATH), q }, OWN_PATH);

const publishedOf = (status: CourseStatusFilter | null): string | null =>
  status === null ? null : String(status === 'published');

/** The query the API is asked with: the same state, one page. `single` as the API means it. */
export function toApiQuery(state: ListState, single?: boolean): string {
  return new URLSearchParams(
    keep([
      ['search', state.q],
      ['single', single === undefined ? null : String(single)],
      ['published', publishedOf(state.status)],
      ['kind', state.type],
      ['category', state.category],
      ['includeSubcategories', state.category ? 'true' : null],
      ['cursor', state.after],
      ['limit', String(state.size)],
    ]),
  ).toString();
}

export type Filters = Pick<ListState, 'q' | 'status' | 'type' | 'category'>;

/** A new search or filter starts again at the first page. */
export function withFilters(state: ListState, change: Partial<Filters>): ListState {
  return { ...firstPage(state), ...change };
}

/** The same list with nothing searched or filtered. */
export const clearedHref = (state: ListState, base: string): string =>
  listHref(withFilters(state, { q: null, status: null, type: null, category: null }), base);

export const hasFilters = (state: ListState): boolean =>
  [state.q, state.status, state.type, state.category].some((value) => value !== null);
