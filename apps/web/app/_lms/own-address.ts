import 'server-only';
import { companyAddresses } from '../_api/company';
import { readMyLms } from '../_api/my-lms';

/** The address of the company that is open, such as `north-1`. Null: links work without one. */
export async function ownAddress(): Promise<string | null> {
  const mine = companyAddresses() ? await readMyLms() : null;
  return (mine?.ok && mine.data.items.find(({ open }) => open)?.slug) || null;
}
