import 'server-only';
import type { MyLms } from '@open-lms/contracts';
import { companyAddresses } from '../_api/company';
import { readMyLms } from '../_api/my-lms';
import { signInSettings } from '../_auth/settings';
import { ROLE_LABELS } from '../admin/_menu/access';
import type { LmsRow } from './row';

const LEARNER = 'Learner';

const labelsOf = (roles: readonly string[]): string[] =>
  Object.entries(ROLE_LABELS).flatMap(([role, label]) => (roles.includes(role) ? [label] : []));

function rowOf(lms: MyLms, host: string): LmsRow {
  const { id, name, slug, logo, roles, unitRoles, open } = lms;
  const everywhere = labelsOf(roles);
  const labels = [...new Set([...everywhere, ...labelsOf(unitRoles)])];
  const address = companyAddresses() ? slug : null;
  return {
    id,
    name,
    open,
    address: address && `${host}/${address}`,
    // The only place another LMS's logo can be read from: its own sign-in page.
    logo:
      address && logo
        ? `/learner-api/companies/${address}/logo?v=${encodeURIComponent(logo)}`
        : null,
    role: labels.join(', ') || LEARNER,
    runs: everywhere.includes(ROLE_LABELS.admin),
  };
}

export function rowsOf(items: readonly MyLms[]): LmsRow[] {
  const host = new URL(signInSettings()?.webUrl ?? 'http://localhost').host;
  return items.map((lms) => rowOf(lms, host));
}

/**
 * For the settings of an account: its LMSs, once there are two or more. An answer that does not
 * come leaves the list out, and the rest of the settings work on.
 */
export async function loadLmsRows(manyLms: true | undefined): Promise<LmsRow[] | undefined> {
  const mine = manyLms ? await readMyLms() : null;
  return mine?.ok && mine.data.items.length > 1 ? rowsOf(mine.data.items) : undefined;
}
