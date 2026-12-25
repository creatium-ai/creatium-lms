'use client';

import { PageSizeSelect, Pagination } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { PAGE_SIZES, rangeText, type PageSize, type Place } from './page-numbers';
import type { PagerProps } from './Pager';
import * as S from './styles';

export interface PagerNumbers {
  /** Null when the address does not say which page it is. */
  place: Place | null;
  size: PageSize;
  onSize: (size: PageSize) => void;
}

const [SMALLEST] = PAGE_SIZES;

const Range = ({ place }: { place: Place }): JSX.Element => (
  <>
    <S.WideWord>Showing </S.WideWord>
    {rangeText(place)}
  </>
);

type PageNumbersProps = Pick<PagerProps, 'label' | 'previous' | 'next' | 'onPage'> & {
  place: Place;
} & Pick<PagerNumbers, 'size' | 'onSize'>;

/** Which rows these are, how many to a page, and the pages before and after. */
export function PageNumbers(props: PageNumbersProps): JSX.Element {
  const { label, place, size, onSize, previous, next, onPage } = props;
  const { page, total } = place;
  if (page === 1 && next === null && total !== null && total <= SMALLEST) {
    return (
      <S.PagerRoot aria-label={label}>
        <S.PagerCount>
          <Range place={place} />
        </S.PagerCount>
      </S.PagerRoot>
    );
  }
  const turn = (to: number): void =>
    to > page ? onPage('next', next) : onPage('back', previous.known ? previous.after : null);
  const chosen = (rows: number): void => {
    const known = PAGE_SIZES.find((option) => option === rows);
    if (known) {
      onSize(known);
    }
  };
  return (
    <Pagination
      page={page}
      pageSize={size}
      total={total}
      hasNextPage={next !== null}
      onPageChange={turn}
      onPageSizeChange={chosen}
      pageSizeOptions={PAGE_SIZES}
      // A new size starts at the first page: the API has no cursor for the row that was on top.
      pageSizeSlot={(slot) => <PageSizeSelect {...slot} onChange={chosen} />}
      labels={{
        nav: label,
        previous: page === 1 || previous.known ? 'Previous page' : 'First page',
        range: (): ReactNode => <Range place={place} />,
      }}
    />
  );
}
