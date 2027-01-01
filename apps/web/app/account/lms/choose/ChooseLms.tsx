'use client';

import type { JSX } from 'react';
import { useTexts } from '../../../_language/LanguageProvider';
import { LmsList } from '../../../_lms/LmsList';
import { NEW_LMS_PATH } from '../../../_lms/paths';
import type { LmsRow } from '../../../_lms/row';
import { CHOOSE_WORDS } from '../../../_lms/words';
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
    .map((lms) => ({ ...lms, address: null, open: false }));

/** One press opens an LMS. The rest of sign-in is behind the person, so it is the same card. */
export function ChooseLms({ brand, items, last, to, canCreate }: ChooseLmsProps): JSX.Element {
  const { title, newLms } = useTexts(CHOOSE_WORDS);
  return (
    <EntryPage brand={brand} label={title} title={title} lead="">
      <LmsList items={inOrder(items, last)} to={to} />
      {canCreate ? (
        <Foot>
          <FootLink href={NEW_LMS_PATH}>{newLms}</FootLink>
        </Foot>
      ) : null}
    </EntryPage>
  );
}
