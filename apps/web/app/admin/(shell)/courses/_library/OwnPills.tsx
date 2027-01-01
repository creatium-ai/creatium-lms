'use client';

import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import { KindPills } from './KindPills';
import { kindHref } from './library-state';

/** The filters of the library on the page of what is assigned on its own: each leads back to it. */
export function OwnPills({
  q,
  hasPackageItems,
}: {
  q: string | null;
  hasPackageItems?: boolean;
}): JSX.Element {
  const router = useRouter();
  return (
    <KindPills
      shown="own"
      q={q}
      hasOwn
      hasPackageItems={hasPackageItems}
      onKind={(type) => router.push(kindHref({ type, q }))}
    />
  );
}
