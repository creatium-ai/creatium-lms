import { QuestionListQuery } from '@open-lms/contracts';
import {
  first,
  parseSearchState,
  readParam,
  refusedSearch,
  type AddressParams,
  type SearchState,
} from '../../../_list/search-state';
import { LIBRARY_PATH } from '../_library/library-state';

export const QUESTIONS_PATH = `${LIBRARY_PATH}/questions`;
/** The questions, for focus to go to when the row it was on is gone. */
export const QUESTIONS_LIST_ID = 'questions';
/** Where this tab keeps the trail of pages of the list. */
export const QUESTIONS_TRAIL = 'lms_questions_trail';
const PAGE_SIZE = 25;

/** Everything that decides what the question bank shows. It lives in the address. */
export interface QuestionState extends SearchState {
  category: string | null;
  /** What was put away, in place of what is offered. */
  archived: boolean;
}

const { search, cursor, category } = QuestionListQuery.shape;

export const parseQuestionState = (params: AddressParams): QuestionState => ({
  ...parseSearchState(params, { q: search, cursor }),
  category: readParam(category, params.category),
  archived: first(params.archived) === '1',
});

export const questionSearchRefused = (params: AddressParams): boolean =>
  refusedSearch(search, params);

const query = (entries: readonly [string, string | null][]): string =>
  new URLSearchParams(
    entries.filter((entry): entry is [string, string] => entry[1] !== null),
  ).toString();

/** The address of the question bank in this state. */
export function questionsHref(state: QuestionState): string {
  const asked = query([
    ['q', state.q],
    ['category', state.category],
    ['archived', state.archived ? '1' : null],
    ['after', state.after],
  ]);
  return asked === '' ? QUESTIONS_PATH : `${QUESTIONS_PATH}?${asked}`;
}

/** The query the API is asked with: the same state, one page. */
export const questionsApiQuery = (state: QuestionState): string =>
  query([
    ['search', state.q],
    ['category', state.category],
    ['archived', state.archived ? 'true' : null],
    ['cursor', state.after],
    ['limit', String(PAGE_SIZE)],
  ]);

/** A new search or filter starts again with the first page. */
export const withFilters = (
  state: QuestionState,
  change: Partial<Pick<QuestionState, 'q' | 'category' | 'archived'>>,
): QuestionState => ({ ...state, ...change, after: null });

export const isFiltered = ({ q, category: chosen }: QuestionState): boolean =>
  q !== null || chosen !== null;
