import type { Paged } from './navigation';
import type { Step } from './paging';
import { first, type AddressParams } from './search-state';

/** How many rows a page may have. */
export const PAGE_SIZES = [25, 50, 100] as const;
export type PageSize = (typeof PAGE_SIZES)[number];
export const USUAL_SIZE: PageSize = 50;

/** A list whose address says which page it is on: the API's cursor only says where to go on. */
export interface Numbered extends Paged {
  /** Null on the first page, and for a link from before pages had numbers. */
  page: number | null;
  size: PageSize;
}

const sizeIn = (raw: string | undefined, usual: PageSize): PageSize =>
  PAGE_SIZES.find((size) => String(size) === raw) ?? usual;

const LATER_PAGE = /^([2-9]|[1-9]\d{1,5})$/;

/**
 * The page and its size from the address. Anything nobody could have chosen is dropped. `usual` is
 * the size a list starts with.
 */
export function readNumbers(
  params: AddressParams,
  after: string | null,
  usual: PageSize = USUAL_SIZE,
): Pick<Numbered, 'page' | 'size'> {
  const page = first(params.page) ?? '';
  return {
    page: after !== null && LATER_PAGE.test(page) ? Number(page) : null,
    size: sizeIn(first(params.size), usual),
  };
}

export function numberEntries(
  { after, page, size }: Numbered,
  usual: PageSize = USUAL_SIZE,
): [string, string][] {
  const entries: [string, string | null][] = [
    ['size', size === usual ? null : String(size)],
    ['page', after === null || page === null ? null : String(page)],
  ];
  return entries.filter((entry): entry is [string, string] => entry[1] !== null);
}

/** The first page of the same list, as after a new search, filter or size. */
export const firstPage = <S extends Numbered>(state: S): S => ({
  ...state,
  after: null,
  page: null,
});

/** A list with page numbers in its address, or one without. */
type MaybeNumbered = Paged & Partial<Pick<Numbered, 'page'>>;

const pageOf = ({ after, page }: MaybeNumbered): number | null =>
  after === null ? 1 : (page ?? null);

/** The state one page on or back, at the cursor `after`. */
export function pageTurned<S extends MaybeNumbered>(state: S, step: Step, after: string | null): S {
  if (!('page' in state)) {
    return { ...state, after };
  }
  const from = pageOf(state);
  const page = after === null || from === null ? null : from + (step === 'next' ? 1 : -1);
  return { ...state, after, page };
}

export interface ShownRows {
  rows: number;
  /** The API's cursor for the next page, null when the list ends here. */
  next: string | null;
  /** All rows of the list, if the API counted them. */
  total?: number | undefined;
}

export interface Place {
  page: number;
  /** Null when the API did not count and there is more to come. */
  total: number | null;
  /** The first and the last row on screen, counted from 1. */
  from: number;
  to: number;
}

/**
 * Where the rows on screen are in the whole list, or null when the address does not say which
 * page it is. An address can be written by hand and rows come and go while a list is counted, so
 * what the rows themselves show wins.
 */
export function placeOf(state: Numbered, { rows, next, total }: ShownRows): Place | null {
  const said = pageOf(state);
  if (said === null) {
    return null;
  }
  const { size } = state;
  const endOf = (page: number): number => (page - 1) * size + rows;
  if (total === undefined) {
    const all = next === null ? endOf(said) : null;
    return { page: said, total: all, from: endOf(said) - rows + 1, to: endOf(said) };
  }
  const pages = Math.max(1, Math.ceil(total / size));
  const page = next === null ? pages : Math.max(1, Math.min(said, pages - 1));
  const to = endOf(page);
  const all = Math.max(total, next === null ? to : to + 1);
  return { page, total: all, from: to - rows + 1, to };
}

const shown = new Intl.NumberFormat('en-US');

/** "51–100 of 1,240", or "51–100" when nobody counted. */
export function rangeText({ from, to, total }: Omit<Place, 'page'>): string {
  const range = from === to ? shown.format(from) : `${shown.format(from)}\u2013${shown.format(to)}`;
  return total === null ? range : `${range} of ${shown.format(total)}`;
}
