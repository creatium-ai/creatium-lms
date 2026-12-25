import type { ReactNode } from 'react';
import type { PageWindow } from './pageModel';

/** Every string Pagination renders; pass a partial set to translate. */
export interface PaginationLabels {
  /** Name of the `nav` landmark. */
  nav: string;
  previous: string;
  next: string;
  /** Name of the rows-per-page choice. */
  rowsPerPage: string;
  /** Range text, or parts of it to style; an empty string hides it. */
  range: (window: PageWindow) => ReactNode;
  /** Page position text. */
  page: (window: PageWindow) => string;
}

const count = new Intl.NumberFormat('en-US');
const n = (value: number): string => count.format(value);

function rangeText({ from, to, total }: PageWindow): string {
  if (total === null) {
    return '—';
  }
  return total === 0 ? '' : `Showing ${n(from)}–${n(to)} of ${n(total)}`;
}

function pageText({ page, pages }: PageWindow): string {
  return pages === null ? `Page ${n(page)}` : `Page ${n(page)} of ${n(pages)}`;
}

export const defaultPaginationLabels = {
  nav: 'Pagination',
  previous: 'Previous page',
  next: 'Next page',
  rowsPerPage: 'Rows per page',
  range: rangeText,
  page: pageText,
} satisfies PaginationLabels;
