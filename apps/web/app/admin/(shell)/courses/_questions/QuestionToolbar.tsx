'use client';

import { MAX_SEARCH_LENGTH } from '@open-lms/contracts';
import { Select } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ListSearch } from '../../../_list/ListSearch';
import type { Navigate } from '../../../_list/navigation';
import { searchable } from '../../../_list/search-state';
import { PLACES } from '../_library/copy';
import { TypeField } from '../_library/styles';
import { Find, Status, Toolbar } from '../_list/styles';
import { QUESTIONS_COPY as C } from './copy';
import type { QuestionsView } from './load';
import { withFilters, type QuestionState } from './question-state';

const ANY = '';

/** The category of the address stays in the menu, also when its last question is gone. */
const namesOf = ({ categories, state: { category } }: QuestionsView): readonly string[] =>
  category === null || categories.some((name) => name.toLowerCase() === category.toLowerCase())
    ? categories
    : [category, ...categories];

const chosenOf = ({ categories, state: { category } }: QuestionsView): string =>
  categories.find((name) => name.toLowerCase() === category?.toLowerCase()) ?? category ?? ANY;

export interface QuestionToolbarProps {
  view: QuestionsView;
  go: Navigate<QuestionState>;
}

function Category({ view, go }: QuestionToolbarProps): JSX.Element {
  const names = namesOf(view).map((name) => ({ value: name, label: name }));
  return (
    <Select
      aria-label={C.category}
      options={[{ value: ANY, label: C.anyCategory }, ...names]}
      value={chosenOf(view)}
      active={view.state.category !== null}
      onChange={(value) =>
        go((asked) => withFilters(asked, { category: value === ANY ? null : value }), 'push')
      }
    />
  );
}

/** The category, what is offered or was archived, and the search. Each change is a new address. */
export function QuestionToolbar({ view, go }: QuestionToolbarProps): JSX.Element | null {
  const { state } = view;
  if (!searchable(view) && !state.archived && view.categories.length === 0) {
    return null;
  }
  return (
    <Toolbar role="search" aria-label={C.filters}>
      <TypeField>
        <Category view={view} go={go} />
      </TypeField>
      <Find data-short="">
        <Status>
          <Select
            aria-label={C.show}
            options={PLACES}
            value={state.archived ? 'archived' : 'offered'}
            active={state.archived}
            onChange={(value) =>
              go((asked) => withFilters(asked, { archived: value === 'archived' }), 'push')
            }
          />
        </Status>
        <ListSearch
          query={state.q}
          onQuery={(q) => go((asked) => withFilters(asked, { q }), 'replace')}
          label={C.search}
          placeholder={C.search}
          maxLength={MAX_SEARCH_LENGTH}
          size="md"
          spokenHint
        />
      </Find>
    </Toolbar>
  );
}
