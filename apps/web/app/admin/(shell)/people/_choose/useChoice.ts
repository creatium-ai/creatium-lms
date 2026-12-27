import { useState } from 'react';
import { filterKey } from '../_list/list-state';
import type { ListView } from '../_list/load';
import { NOBODY, pick, whyNot, type Chosen } from './choice';

interface Person {
  id: string;
  name: string | null;
  email: string;
  status: Parameters<typeof whyNot>[0]['status'];
}

/** What the viewer may do with several people at once. */
export interface May {
  enrol: boolean;
  group: boolean;
}

/**
 * The people chosen in one search: kept from page to page, gone with another search or filter.
 * Null for a viewer who may do nothing with them.
 */
export function useChoice(search: string, page: readonly Person[], may: May) {
  const [kept, setKept] = useState<{ search: string; chosen: Chosen }>({ search, chosen: NOBODY });
  if (kept.search !== search) {
    setKept({ search, chosen: NOBODY });
  }
  if (!may.enrol && !may.group) {
    return null;
  }
  const chosen = kept.search === search ? kept.chosen : NOBODY;
  const choose = (ids: readonly string[]): void =>
    setKept({ search, chosen: pick(chosen, ids, page) });
  const unavailable = (id: string): string | undefined => {
    // Someone deactivated after being chosen still counts, so their tick can be taken off.
    const person = chosen.has(id) ? undefined : page.find((one) => one.id === id);
    return person && whyNot(person);
  };
  return { chosen, choose, unavailable, clear: () => choose([]), may };
}

export type Choice = NonNullable<ReturnType<typeof useChoice>>;

/** The choice for the list as it now is, and who is on the page. */
export function useChoiceOn(view: ListView, may: May) {
  const page = view.kind === 'people' ? view.people : [];
  const choice = useChoice(filterKey(view.state), page, may);
  return { choice, pageIds: page.map(({ id }) => id) };
}
