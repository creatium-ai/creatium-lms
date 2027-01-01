'use client';

import { SearchField } from '@open-lms/maker-ui';
import { useId, useMemo, type JSX } from 'react';
import type { ShellGroup } from '../_ui/shell-model';
import { SEARCH_COPY as C } from './copy';
import { Results } from './Results';
import { Field } from './styles';
import { MAX_SEARCH } from './types';
import { optionId, optionsOf, useChoice } from './useChoice';
import { useSearch } from './useSearch';

export interface SearchBoxProps {
  /** The menu of this person, which has the pages they may open. */
  menu: readonly ShellGroup[];
  /** A result was opened. */
  onOpen: () => void;
}

/** The field and what it found. The arrows move through the results while the field keeps focus. */
export function SearchBox({ menu, onOpen }: SearchBoxProps): JSX.Element {
  const list = useId();
  const { typed, type, shown, isSearching, again } = useSearch(menu);
  const groups = useMemo(() => optionsOf(shown.groups), [shown]);
  const count = groups.reduce((sum, { options }) => sum + options.length, 0);
  const { at, press } = useChoice({ shown, count, list, isOld: isSearching });
  const isOpen = count > 0;
  return (
    <>
      <Field>
        <SearchField
          size="md"
          role="combobox"
          aria-label={C.open}
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={isOpen ? list : undefined}
          aria-activedescendant={isOpen ? optionId(list, at) : undefined}
          autoComplete="off"
          maxLength={MAX_SEARCH}
          placeholder={C.placeholder}
          value={typed}
          onChange={type}
          onKeyDown={press}
        />
      </Field>
      <Results
        {...{ list, groups, count, at, isSearching, onOpen }}
        text={shown.text}
        failed={shown.failed}
        onAgain={again}
      />
    </>
  );
}
