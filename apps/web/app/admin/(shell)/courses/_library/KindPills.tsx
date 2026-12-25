'use client';

import { LibraryKind } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import { ownHref } from '../_list/list-state';
import { Pills } from '../_list/styles';
import { KIND_FILTERS, LIBRARY_COPY as C } from './copy';

const ANY = 'any';
const OWN = 'own';
const KINDS = [{ value: ANY, label: C.anyType }, ...KIND_FILTERS];
const WITH_OWN = [...KINDS, { value: OWN, label: C.own }];
const kindOf = (value: string): LibraryKind | null => LibraryKind.safeParse(value).data ?? null;

export interface KindPillsProps {
  /** What is shown now: one type, all of them, or what is assigned on its own. */
  shown: LibraryKind | typeof OWN | null;
  /** The search that is on, which goes with the person to the other page. */
  q: string | null;
  /** There is something that is assigned on its own. */
  hasOwn: boolean;
  onKind: (kind: LibraryKind | null) => void;
}

/** The types of the library. What is assigned on its own is the last, on a page of its own. */
export function KindPills({ shown, q, hasOwn, onKind }: KindPillsProps): JSX.Element {
  const router = useRouter();
  return (
    <Pills
      aria-label={C.type}
      options={hasOwn ? WITH_OWN : KINDS}
      value={shown ?? ANY}
      onChange={(value) => (value === OWN ? router.push(ownHref(q)) : onKind(kindOf(value)))}
    />
  );
}
