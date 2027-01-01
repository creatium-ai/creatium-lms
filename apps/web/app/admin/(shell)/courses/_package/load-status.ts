import 'server-only';
import { fetchPackagesStatus } from '../../../../_api/packages-status';
import type { PackagesStatusProps } from './PackagesStatus';

type Offered = Required<Omit<PackagesStatusProps, 'children'>>;

/** What to offer. A status that could not be read is no reason to say that packages are off. */
export async function loadPackagesStatus(): Promise<Offered> {
  const answer = await fetchPackagesStatus();
  return answer.ok
    ? { takesPackages: answer.data.configured, library: answer.data.library === true }
    : { takesPackages: true, library: false };
}

/** Whether to offer packages for courses. */
export const loadTakesPackages = async (): Promise<boolean> =>
  (await loadPackagesStatus()).takesPackages;
