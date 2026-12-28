'use client';

import { MAX_SEARCH_LENGTH } from '@open-lms/contracts';
import { SearchField, Select } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';
import { categoryPaths } from '../_category/category-paths';
import { DELETED_OPTION, LIST_COPY, STATUS_OPTIONS, TYPE_OPTIONS } from '../_copy/courses';
import { OWN_PATH, parseListState, withFilters, type Filters, type ListState } from './list-state';
import { LookSwitch } from './LookSwitch';
import type { ListNavigation } from './navigation';
import * as S from './styles';

const ALL = 'all';
/** Next to "All". The rest are in a menu, so the row stays short. */
const MOST_PILLS = 4;

// The address parser is the one place that knows what the API accepts.
const read = (name: 'status' | 'type', value: string): Partial<Filters> =>
  ({ [name]: parseListState({ [name]: value }, OWN_PATH)[name] }) as Partial<Filters>;
const searchOf = (value: string): string | null => parseListState({ q: value }).q;

/**
 * The text in the search box. While it is typed the box leads and the address follows; when the
 * address changes on its own (Back, or a link that clears it) the box follows the address.
 */
export function useSearchBox(q: string | null, ask: (q: string | null) => void) {
  const [text, setText] = useState(q ?? '');
  const asked = useRef(q);
  useEffect(() => {
    if (q !== asked.current) {
      asked.current = q;
      setText(q ?? '');
    }
  }, [q]);
  const search = (value: string) => {
    const next = searchOf(value);
    setText(value);
    if (next !== asked.current) {
      asked.current = next;
      ask(next);
    }
  };
  return { text, search };
}

type Change = (filters: Partial<Filters>, how: 'push' | 'replace') => void;

type FilterProps = Pick<ListState, 'status' | 'type'> & {
  change: Change;
  /** Shows the deleted courses. Left out where nobody can ask for them. */
  onDeleted: (() => void) | undefined;
};

const chosen = (value: string | null) => ({ value: value ?? ALL, active: value !== null });

/** Published or not, or deleted, and the type where courses have one. */
function Choices(props: FilterProps & { hasTypes: boolean }): JSX.Element {
  const { hasTypes, status, type, change, onDeleted } = props;
  const choose = (value: string | null) =>
    value === DELETED_OPTION.value ? onDeleted?.() : change(read('status', value ?? ALL), 'push');
  return (
    <>
      <S.Status>
        <Select
          aria-label={LIST_COPY.status}
          options={onDeleted ? [...STATUS_OPTIONS, DELETED_OPTION] : STATUS_OPTIONS}
          {...chosen(status)}
          onChange={choose}
        />
      </S.Status>
      {hasTypes ? (
        <S.Status>
          <Select
            aria-label={LIST_COPY.type}
            options={TYPE_OPTIONS}
            {...chosen(type)}
            onChange={(value) => change(read('type', value ?? ALL), 'push')}
          />
        </S.Status>
      ) : null}
    </>
  );
}

interface CategoriesProps {
  names: readonly string[];
  chosen: string | null;
  change: Change;
}

/** The categories past the first few, in a menu that names the chosen one. */
function MoreCategories({ names, at, choose }: MoreCategoriesProps): JSX.Element {
  const rest = names.slice(MOST_PILLS);
  const chosen = at >= MOST_PILLS;
  return (
    <S.MoreCategories>
      <Select
        aria-label={LIST_COPY.moreCategories}
        options={[
          { value: ALL, label: LIST_COPY.more },
          ...rest.map((label, index) => ({ value: String(index + MOST_PILLS), label })),
        ]}
        value={chosen ? String(at) : ALL}
        active={chosen}
        onChange={(value) => choose(value ?? ALL)}
      />
    </S.MoreCategories>
  );
}

interface MoreCategoriesProps {
  names: readonly string[];
  /** The place of the chosen one. */
  at: number;
  choose: (value: string) => void;
}

/** The categories in use. A name is any text, so each is told apart from "All" by its place. */
function Categories({ names, chosen, change }: CategoriesProps): JSX.Element {
  const at = names.findIndex((name) => name.toLowerCase() === chosen?.toLowerCase());
  const choose = (value: string) => change({ category: names[Number(value)] ?? null }, 'push');
  // A menu with one entry would take more room than that entry.
  const shown = names.length > MOST_PILLS + 1 ? names.slice(0, MOST_PILLS) : names;
  return (
    <S.Categories>
      <S.Pills
        aria-label={LIST_COPY.category}
        options={[
          { value: ALL, label: LIST_COPY.allCategories },
          ...shown.map((label, index) => ({ value: String(index), label })),
        ]}
        // None of these for the courses without a category, so "All" can be pressed from there.
        value={chosen === null ? ALL : String(at)}
        onChange={choose}
      />
      {shown.length < names.length ? (
        <MoreCategories names={names} at={at} choose={choose} />
      ) : null}
    </S.Categories>
  );
}

export interface CourseToolbarProps {
  state: ListState;
  go: ListNavigation['go'];
  categories: readonly string[];
  hasTypes: boolean;
  onDeleted?: FilterProps['onDeleted'];
  /** Stands before the rest. */
  lead?: ReactNode;
}

/** The categories, the filters, the search box and how the courses are shown. Each change is a new address, from its first page. */
export function CourseToolbar(props: CourseToolbarProps): JSX.Element {
  const { state, go, categories, hasTypes, onDeleted, lead } = props;
  const change: Change = (filters, how) =>
    go((asked: ListState) => withFilters(asked, filters), how);
  // Typing replaces the address, so Back does not step through every letter.
  const { text, search } = useSearchBox(state.q, (q) => change({ q }, 'replace'));
  return (
    <S.Toolbar role="search">
      {lead}
      {categories.length > 0 ? (
        <Categories names={categoryPaths(categories)} chosen={state.category} change={change} />
      ) : null}
      <S.Find data-full={hasTypes || undefined}>
        <Choices {...{ hasTypes, change, onDeleted }} status={state.status} type={state.type} />
        <SearchField
          aria-label={LIST_COPY.search}
          placeholder={LIST_COPY.searchHint}
          size="md"
          value={text}
          maxLength={MAX_SEARCH_LENGTH}
          debounceMs={350}
          onChange={search}
          onSearch={search}
        />
        <LookSwitch
          look={state.look}
          onChange={(look) => go((asked) => ({ ...asked, look }), 'replace')}
        />
      </S.Find>
    </S.Toolbar>
  );
}
