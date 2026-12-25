import { NO_ROLE } from '@open-lms/contracts';
import { EVERYONE, STATUS_CHOICES } from '../_copy/people';
import { LEARNER_LABEL, roleLabel } from '../_copy/roles';
import type { Filters, ListState } from './list-state';

export type ShownRole = NonNullable<Filters['role']>;
type Chosen = Pick<Filters, 'role' | 'status'>;

/** "Managers"; people who hold no role are learners. */
export const roleWords = (role: ShownRole): string =>
  `${role === NO_ROLE ? LEARNER_LABEL : roleLabel(role)}s`;

/** Who the list is narrowed to: "Everyone", "Managers", "Invited" or "Managers, invited". */
export function chosenWords({ role, status }: Chosen): string {
  const state = status && STATUS_CHOICES[status];
  if (role === null) {
    return state ?? EVERYONE;
  }
  return state === null ? roleWords(role) : `${roleWords(role)}, ${state.toLowerCase()}`;
}

/** Why nobody is listed, in a few words. */
export function nobodyWords({ q, role, status }: ListState): string {
  if (q !== null) {
    return 'No one matches that search';
  }
  if (role !== null) {
    return status === null ? `No ${roleWords(role).toLowerCase()} yet` : 'No one matches that';
  }
  return `No one is ${chosenWords({ role, status }).toLowerCase()}`;
}
