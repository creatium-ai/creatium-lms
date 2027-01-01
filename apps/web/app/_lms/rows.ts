import 'server-only';
import type { MyLms } from '@open-lms/contracts';
import { companyAddresses } from '../_api/company';
import { readMyLms } from '../_api/my-lms';
import type { Texts } from '../_language/texts';
import { signInSettings } from '../_auth/settings';
import { ROLE_LABELS } from '../admin/_menu/access';
import { ROLE_COPY } from './copy';
import type { LmsRow } from './row';

type RoleTexts = Texts<typeof ROLE_COPY>;
const ROLES = Object.keys(ROLE_LABELS) as (keyof typeof ROLE_LABELS)[];

/** In the order of the roles, whatever the order they come in. */
const labelsOf = (held: readonly string[], texts: RoleTexts): string[] =>
  ROLES.flatMap((role) => (held.includes(role) ? [texts[role]] : []));

function rowOf(lms: MyLms, host: string, texts: RoleTexts): LmsRow {
  const { id, name, slug, logo, roles, unitRoles, open } = lms;
  const everywhere = labelsOf(roles, texts);
  const labels = [...new Set([...everywhere, ...labelsOf(unitRoles, texts)])];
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
    role: labels.join(', ') || texts.learner,
    runs: everywhere.includes(texts.admin),
  };
}

export function rowsOf(items: readonly MyLms[], texts: RoleTexts = ROLE_COPY): LmsRow[] {
  const host = new URL(signInSettings()?.webUrl ?? 'http://localhost').host;
  return items.map((lms) => rowOf(lms, host, texts));
}

/**
 * For the settings of an account: its LMSs, once there are two or more. An answer that does not
 * come leaves the list out, and the rest of the settings work on.
 */
export async function loadLmsRows(manyLms: true | undefined): Promise<LmsRow[] | undefined> {
  const mine = manyLms ? await readMyLms() : null;
  return mine?.ok && mine.data.items.length > 1 ? rowsOf(mine.data.items) : undefined;
}
