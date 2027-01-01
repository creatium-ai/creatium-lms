import type { NotificationPeople } from '@open-lms/contracts';
import { useState } from 'react';
import { peopleAction } from './audience-actions';
import type { Person } from './draft';
import type { Filter } from './Filters';

export const max = 500;
export const narrow = 'You can choose up to 500 people in all. Narrow the filter.';
interface Choice {
  people: Person[];
  matches?: Set<string>;
  pending?: Filter;
  error?: string;
  /** What the list showed is not what there is any more, so nobody was chosen. */
  isOld?: boolean;
}

type Shown = Pick<NotificationPeople, 'items' | 'total'>;

function merge(people: Person[], shown: Shown, result: NotificationPeople | null): Choice {
  if (!result) {
    return { people, error: 'Could not choose everyone. Try again.' };
  }
  const found = new Set(result.items.map((p) => p.id));
  if (result.total !== shown.total || shown.items.some((p) => !found.has(p.id))) {
    return { people, error: 'The list has changed. Check it and choose again.', isOld: true };
  }
  const all = new Map(people.map((p) => [p.id, p]));
  for (const person of result.items) {
    all.set(person.id, person);
  }
  if (result.nextCursor || all.size > max) {
    return { people, error: narrow };
  }
  return { people: [...all.values()], matches: found };
}

export function useSelection(initial: Person[], focus: () => void) {
  const [{ people, matches, pending, error, isOld }, update] = useState<Choice>({
    people: initial,
  });
  const ids = new Set(people.map((p) => p.id));
  const clear = !!matches?.size && [...matches].every((id) => ids.has(id));
  // Taking somebody out ends "Choose all", which would bring them back.
  const set = (people: Person[]) =>
    update(({ people: before, pending, ...state }) => ({
      ...state,
      people,
      pending: people.length < before.length ? undefined : pending,
      error: undefined,
    }));
  function toggle(person: Person) {
    set(ids.has(person.id) ? people.filter((p) => p.id !== person.id) : [...people, person]);
  }
  async function choose(filter: Filter, shown: Shown) {
    if (pending) {
      return;
    }
    if (clear) {
      return update({ people: people.filter((p) => !matches.has(p.id)) });
    }
    if ((shown.total ?? 0) > max) {
      return focus();
    }
    // Its own object, so an earlier request that was given up cannot answer for this one.
    const request = { ...filter };
    update({ people, pending: request });
    const result = await peopleAction({ ...filter, matches: 'all' }).catch(() => null);
    // A filter change drops the pending request, even if the same search is typed again.
    update((state) => (state.pending === request ? merge(state.people, shown, result) : state));
  }
  function reset() {
    update((state) => ({ people: state.people }));
  }
  return { people, ids, toggle, set, choose, clear, busy: !!pending, error, isOld, reset };
}

export type Selection = ReturnType<typeof useSelection>;
