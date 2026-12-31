'use client';

import { LibraryReadKind } from '@open-lms/contracts';
import { Select } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import { ownHref } from '../_list/list-state';
import { Pills } from '../_list/styles';
import { KIND_FILTERS, LIBRARY_COPY as C, PACKAGE_FILTERS } from './copy';
import type { LibraryFilterKind } from './library-state';
import { TypeField } from './styles';

const ANY = 'any';
const OWN = 'own';
const KINDS = [{ value: ANY, label: C.anyType }, ...KIND_FILTERS];
const WITH_PACKAGES = [{ value: ANY, label: C.allTypes }, ...PACKAGE_FILTERS, ...KIND_FILTERS];
const OWN_OPTION = { value: OWN, label: C.own };

export interface KindPillsProps {
  /** What is shown now: one type, all of them, or what is assigned on its own. */
  shown: LibraryFilterKind | typeof OWN | null;
  /** The search that is on, which goes with the person to the other page. */
  q: string | null;
  /** There is something that is assigned on its own. */
  hasOwn: boolean;
  hasPackageItems?: boolean;
  onKind: (kind: LibraryFilterKind | null) => void;
}

/** The types of the library. What is assigned on its own is the last, on a page of its own. */
export function KindPills({
  shown,
  q,
  hasOwn,
  hasPackageItems,
  onKind,
}: KindPillsProps): JSX.Element {
  const router = useRouter();
  const onChange = (value: string | null) =>
    value === OWN ? router.push(ownHref(q)) : onKind(LibraryReadKind.safeParse(value).data ?? null);
  const kinds = hasPackageItems ? WITH_PACKAGES : KINDS;
  const options = hasOwn ? [...kinds, OWN_OPTION] : kinds;
  const control = { options, value: shown ?? ANY, onChange };
  return hasPackageItems ? (
    <TypeField>
      <Select
        aria-label={shown === OWN ? C.ownType : C.type}
        {...control}
        active={shown !== null}
      />
    </TypeField>
  ) : (
    <Pills aria-label={C.type} {...control} />
  );
}
