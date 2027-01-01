'use client';

import { useState } from 'react';

/** Show fresh details for the same row, but forget it once it leaves the list. */
export function useOpenRow<T extends { key: string }>(rows: readonly T[]) {
  const [seen, setSeen] = useState<string | null>(null);
  const open = rows.find(({ key }) => key === seen);
  if (seen !== null && open === undefined) {
    setSeen(null);
  }
  return [open, setSeen] as const;
}
