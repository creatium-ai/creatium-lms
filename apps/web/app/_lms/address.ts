import 'server-only';
import { companyAddresses } from '../_api/company';
import type { Me } from '../_api/me';
import { readMyLms } from '../_api/my-lms';

/**
 * Whether it is one of the account's other LMSs, and null when that cannot be read. Asked only of
 * those who may have one.
 */
export async function findAnotherOfMine({ manyLms }: Me, address: string): Promise<boolean | null> {
  if (!manyLms) {
    return false;
  }
  const mine = await readMyLms();
  return mine.ok ? mine.data.items.some(({ slug, open }) => slug === address && !open) : null;
}

/** The same, for where someone goes on to the LMS that is open when it cannot be read. */
export const isAnotherOfMine = async (me: Me, address: string): Promise<boolean> =>
  (await findAnotherOfMine(me, address)) === true;

/** The address of the LMS that is open. Null where it has none, or when it cannot be read. */
export async function openAddress(): Promise<string | null> {
  const mine = companyAddresses() ? await readMyLms() : null;
  return (mine?.ok && mine.data.items.find(({ open }) => open)?.slug) || null;
}
