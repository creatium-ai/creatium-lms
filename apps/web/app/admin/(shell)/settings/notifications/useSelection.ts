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
}

function merge(people: Person[], result: NotificationPeople | null): Choice {
  if (!result) {
    return { people, error: 'Could not choose everyone. Try again.' };
  }
  const all = new Map(people.map((p) => [p.id, p]));
  for (const person of result.items) {
    all.set(person.id, person);
  }
  if (result.nextCursor || all.size > max) {
    return { people, error: narrow };
  }
  return { people: [...all.values()], matches: new Set(result.items.map((p) => p.id)) };
}

export function useSelection(initial: Person[], focus: () => void) {
  const [{ people, matches, pending, error }, update] = useState<Choice>({ people: initial });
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
  async function choose(filter: Filter, total: number) {
    if (pending) {
      return;
    }
    if (clear) {
      return update({ people: people.filter((p) => !matches.has(p.id)) });
    }
    if (total > max) {
      return focus();
    }
    // Its own object, so an earlier request that was given up cannot answer for this one.
    const request = { ...filter };
    update({ people, pending: request });
    const result = await peopleAction({ ...filter, matches: 'all' }).catch(() => null);
    // A filter change drops the pending request, even if the same search is typed again.
    update((state) => (state.pending === request ? merge(state.people, result) : state));
  }
  function reset() {
    update((state) => ({ people: state.people }));
  }
  return { people, ids, toggle, set, choose, clear, busy: !!pending, error, reset };
}

export type Selection = ReturnType<typeof useSelection>;
