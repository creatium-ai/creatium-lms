import 'server-only';
import type { Permission } from '@open-lms/contracts';
import { fetchWaiting } from '../../../../_api/company-registration';

/** How many people wait to be let in, for whoever can open the page that lists them. */
export async function countWaiting(permissions: readonly Permission[]): Promise<number> {
  if (!permissions.includes('people.manage') || !permissions.includes('platform.manage')) {
    return 0;
  }
  const waiting = await fetchWaiting();
  // The list of people matters more: without an answer it is shown all the same.
  return waiting.ok ? waiting.data.total : 0;
}
