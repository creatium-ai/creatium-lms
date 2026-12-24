'use client';

import type { JSX } from 'react';
import { LmsList } from '../../../_lms/LmsList';
import { CHOOSE_LMS_TITLE, NEW_LMS_PATH, NEW_LMS_TITLE } from '../../../_lms/paths';
import type { LmsRow } from '../../../_lms/row';
import type { EntryBrand } from '../../../admin/_entry/BrandName';
import { EntryPage } from '../../../admin/_entry/EntryPage';
import { Foot, FootLink } from '../../../admin/_entry/entry-styles';

export interface ChooseLmsProps {
  brand: EntryBrand;
  items: readonly LmsRow[];
  canCreate: boolean;
}

/** The last one opened comes first. None is open yet to the person, so none is marked. */
const inOrder = (items: readonly LmsRow[]): LmsRow[] =>
  [...items]
    .sort((one, other) => Number(other.open) - Number(one.open))
    .map((lms) => ({ ...lms, address: null, open: false }));

/** One press opens an LMS. The rest of sign-in is behind the person, so it is the same card. */
export function ChooseLms({ brand, items, canCreate }: ChooseLmsProps): JSX.Element {
  return (
    <EntryPage brand={brand} label={CHOOSE_LMS_TITLE} title={CHOOSE_LMS_TITLE} lead="">
      <LmsList items={inOrder(items)} />
      {canCreate ? (
        <Foot>
          <FootLink href={NEW_LMS_PATH}>{NEW_LMS_TITLE}</FootLink>
        </Foot>
      ) : null}
    </EntryPage>
  );
}
