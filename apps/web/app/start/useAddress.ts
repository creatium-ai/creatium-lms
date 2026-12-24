import { CompanySlug, RESERVED_COMPANY_SLUGS } from '@open-lms/contracts';
import { useEffect, useState } from 'react';
import { suggestAddress } from './actions';
import { slugFromName } from './slug';

const PAUSE_MS = 300;

export function useAddress(name: string, editing: boolean, first?: string) {
  const [typed, setTyped] = useState(first);
  const [checked, setChecked] = useState<{ base: string; free: string }>();
  const requested = typed ?? slugFromName(name);
  const base = RESERVED_COMPANY_SLUGS.has(requested) ? slugFromName(requested) : requested;
  const suggestion = checked?.base === base ? checked.free : undefined;
  // A deliberate edit is never silently replaced by the answer to an earlier lookup.
  const slug = typed ?? suggestion ?? base;
  useEffect(() => {
    if (!editing || !CompanySlug.safeParse(base).success) {
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      void suggestAddress(base)
        .then((free) => {
          if (active && free) {
            setChecked({ base, free });
          }
        })
        .catch(() => {
          // A failed suggestion doesn't stop a submission. The API checks again on both writes.
        });
    }, PAUSE_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [base, editing]);
  return { slug, edit: setTyped, alternative: slug !== suggestion ? suggestion : undefined };
}
