import { START_DATE_LIMITS } from '@open-lms/contracts';
import type { WorkKey } from '../_actions/fields';

export const WORK_TITLE = 'Work';
export const DIRECT_MANAGER = 'Direct manager';
export const START_DATE = 'Start date';
/** So that nobody takes them for the manager of a team. */
export const DIRECT_MANAGER_HINT =
  'Who they report to. This gives no access: for that, use the Manager role.';

/** What to say at each of these when it cannot be stored. */
export const WORK_COPY: Readonly<Record<WorkKey, string>> = {
  directManagerId: 'Choose a colleague from the list.',
  startDate: `Enter a whole date from ${START_DATE_LIMITS.first.slice(0, 4)} on, or clear it.`,
};
