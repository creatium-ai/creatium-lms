// Who answers when people ask for a course: the admins, or the direct manager once an admin says so.
import { keyOf } from './brand.ts';
import { PEOPLE } from './personas.ts';

const LEARNER = 'new-learner';
const MANAGER = 'learner';

// The companies where it is on, as the listings are kept.
const on = new Set<string>();

export const managersAnswer = (token: string): boolean => on.has(keyOf(token));
export function letManagersAnswer(token: string, isOn: boolean): void {
  if (isOn) {
    on.add(keyOf(token));
  } else {
    on.delete(keyOf(token));
  }
}

const nameIn = (token: string): string => token.replace(/~.*$/, '');

/** Sam Osei reports to Li Wei, and nobody else here has a direct manager. */
export const isForManager = (asker: string): boolean =>
  managersAnswer(asker) && nameIn(asker) === LEARNER;
export const isManager = (token: string): boolean => nameIn(token) === MANAGER;
export const MANAGER_NAME = PEOPLE[MANAGER].displayName;
