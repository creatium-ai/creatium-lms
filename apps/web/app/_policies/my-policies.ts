import 'server-only';
import type { MyCompanyPolicy } from '@open-lms/contracts';
import { readMyPolicies } from '../_api/company-policies';

/** The company's published policies for a person's own settings. None when they cannot be read. */
export async function loadMyPolicies(): Promise<readonly MyCompanyPolicy[] | undefined> {
  const answer = await readMyPolicies().catch(() => null);
  return answer?.ok && answer.data.items.length > 0 ? answer.data.items : undefined;
}
