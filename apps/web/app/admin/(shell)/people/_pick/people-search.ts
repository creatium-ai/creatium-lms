'use client';

import type { Person } from '@open-lms/contracts';
import type { RemotePage, RemotePageRequest, SelectOption } from '@open-lms/maker-ui';
import { useRef } from 'react';
import { nameOf } from '../_copy/people';
import { findPeopleAction } from './actions';
import { useCursorPages } from './useCursorPages';

export const nameOfPerson = (person: Person): string =>
  nameOf({ name: person.displayName, email: person.email });

const optionOf = (person: Person): SelectOption => ({
  value: person.id,
  label: nameOfPerson(person),
  description: person.email,
});

/** Asks the server for people to pick from, keeping each so the one picked can be checked. */
export function usePeopleSearch(onCurrentPage?: (people: readonly Person[]) => void): {
  loadPage: (request: RemotePageRequest) => Promise<RemotePage>;
  found: (id: string) => Person | undefined;
} {
  const seen = useRef(new Map<string, Person>());
  const loadPage = useCursorPages(findPeopleAction, optionOf, (people) => {
    people.forEach((person) => seen.current.set(person.id, person));
    onCurrentPage?.(people);
  });
  return { loadPage, found: (id) => seen.current.get(id) };
}
