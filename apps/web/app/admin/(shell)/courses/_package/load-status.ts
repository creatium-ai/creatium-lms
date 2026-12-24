import 'server-only';
import { fetchPackagesStatus } from '../../../../_api/packages-status';

/** Whether to offer packages. A status that could not be read is no reason to say they are off. */
export async function loadTakesPackages(): Promise<boolean> {
  const answer = await fetchPackagesStatus();
  return answer.ok ? answer.data.configured : true;
}
