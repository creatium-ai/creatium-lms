'use client';

import type { JSX } from 'react';
import { usePreviousPage } from './navigation';
import { firstPage, placeOf, type Numbered, type PageSize, type ShownRows } from './page-numbers';
import { Pager } from './Pager';
import type { Paging } from './paging';

export interface NumberedPagerProps<S extends Numbered> extends ShownRows {
  /** Names the pager for screen readers, as "Pages of groups". */
  label: string;
  /** How many rows this page shows, for a link that does not say which page it is. */
  countText: string;
  /** Where this tab keeps the list's trail of pages. */
  trail: string;
  state: S;
  hrefOf: (state: S) => string;
  pending: boolean;
  paging: Paging<S>;
}

/** Which rows these are, of how many, with the pages before and after and the size of a page. */
export function NumberedPager<S extends Numbered>(props: NumberedPagerProps<S>): JSX.Element {
  const { label, countText, trail, state, hrefOf, rows, next, total, pending, paging } = props;
  const { after, size } = state;
  const previous = usePreviousPage({ key: trail, filters: hrefOf(firstPage(state)), after, next });
  const onSize = (chosen: PageSize): void =>
    paging.change((asked) => ({ ...firstPage(asked), size: chosen }), 'push');
  return (
    <Pager
      {...{ label, countText, previous, next, pending }}
      onFirstPage={after === null}
      paging={paging.paging}
      onPage={paging.page}
      numbers={{ place: placeOf(state, { rows, next, total }), size, onSize }}
    />
  );
}
