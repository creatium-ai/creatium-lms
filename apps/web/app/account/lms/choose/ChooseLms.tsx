'use client';

import type { JSX } from 'react';
import { LmsList } from '../../../_lms/LmsList';
import { CHOOSE_LMS_TITLE, NEW_LMS_PATH, NEW_LMS_TITLE } from '../../../_lms/paths';
import { addressIfNeeded, type LmsRow } from '../../../_lms/row';
import type { EntryBrand } from '../../../admin/_entry/BrandName';
import { EntryPage } from '../../../admin/_entry/EntryPage';
import { Foot, FootLink } from '../../../admin/_entry/entry-styles';

export interface ChooseLmsProps {
  brand: EntryBrand;
  items: readonly LmsRow[];
  /** The one opened last in this browser, if nobody has signed out since. */
  last?: string;
  /** The home they signed in at. */
  to?: string;
  canCreate: boolean;
}

/** The last one opened comes first. None is open yet to the person, so none is marked. */
const inOrder = (items: readonly LmsRow[], last?: string): LmsRow[] =>
  [...items]
    .sort((one, other) => Number(other.id === last) - Number(one.id === last))
    .map((lms) => ({ ...lms, address: addressIfNeeded(lms, items), open: false }));

/** One press opens an LMS. The rest of sign-in is behind the person, so it is the same card. */
export function ChooseLms({ brand, items, last, to, canCreate }: ChooseLmsProps): JSX.Element {
  return (
    <EntryPage brand={brand} label={CHOOSE_LMS_TITLE} title={CHOOSE_LMS_TITLE} lead="">
      <LmsList items={inOrder(items, last)} to={to} />
      {canCreate ? (
        <Foot>
          <FootLink href={NEW_LMS_PATH}>{NEW_LMS_TITLE}</FootLink>
        </Foot>
      ) : null}
    </EntryPage>
  );
}
