import 'server-only';
import { companyAddresses } from '../_api/company';
import type { Me } from '../_api/me';
import { readMyLms } from '../_api/my-lms';

/** Whether it is one of the account's other LMSs. Asked only of those who may have one. */
export async function isAnotherOfMine({ manyLms }: Me, address: string): Promise<boolean> {
  const mine = manyLms ? await readMyLms() : null;
  return !!mine?.ok && mine.data.items.some(({ slug, open }) => slug === address && !open);
}

/** The address of the LMS that is open. Null where it has none, or when it cannot be read. */
export async function openAddress(): Promise<string | null> {
  const mine = companyAddresses() ? await readMyLms() : null;
  return (mine?.ok && mine.data.items.find(({ open }) => open)?.slug) || null;
}
