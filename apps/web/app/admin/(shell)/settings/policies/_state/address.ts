import type { PolicyPeopleShown } from '@open-lms/contracts';
import { policyPath } from '../_copy';

/** Which people of a policy are shown. It lives in the address. */
export interface PeopleState {
  /** Null: everybody. */
  show: PolicyPeopleShown | null;
  after: string | null;
}

export function peopleHref(id: string, { show, after }: PeopleState): string {
  const query = new URLSearchParams([
    ...(show === null ? [] : [['show', show]]),
    ...(after === null ? [] : [['after', after]]),
  ]).toString();
  return query === '' ? policyPath(id) : `${policyPath(id)}?${query}`;
}
