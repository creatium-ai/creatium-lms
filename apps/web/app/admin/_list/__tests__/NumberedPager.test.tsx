import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import type { ListChange } from '../navigation';
import { numberedHref, type NumberedSearch } from '../numbered-search';
import { NumberedPager } from '../NumberedPager';

const page = vi.fn();
const change = vi.fn<(next: ListChange<NumberedSearch>, how: string) => void>();
const SECOND: NumberedSearch = { q: 'road', after: 'c2', page: 2, size: 25 };

const show = (state: NumberedSearch, more: { next: string | null; total?: number }) =>
  renderInTheme(
    <NumberedPager
      label="Pages of roads"
      countText="25 roads on this page"
      trail="trail"
      hrefOf={(asked) => numberedHref('/list', asked)}
      rows={25}
      pending={false}
      paging={{ results: createRef(), paging: null, page, change }}
      {...{ state, ...more }}
    />,
  );
const text = () => screen.getByRole('navigation', { name: 'Pages of roads' }).textContent;

beforeEach(() => {
  vi.resetAllMocks();
  window.sessionStorage.clear();
});
afterEach(cleanup);

describe('the pager of a list with page numbers', () => {
  it('says which rows these are, of how many, and turns the page', async () => {
    show(SECOND, { next: 'c3', total: 87 });
    expect(text()).toContain('Showing 26\u201350 of 87');
    expect(text()).toContain('Page 2 of 4');
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(page).toHaveBeenCalledWith('next', 'c3');
  });

  it('starts at the first page of the same search with another size', async () => {
    show(SECOND, { next: 'c3', total: 87 });
    await userEvent.click(screen.getByRole('combobox', { name: 'Rows per page' }));
    await userEvent.click(screen.getByRole('option', { name: '100' }));
    const [next, how] = change.mock.calls[0]!;
    expect(next(SECOND)).toEqual({ q: 'road', after: null, page: null, size: 100 });
    expect(how).toBe('push');
  });

  it('says only which rows these are when they were not counted', () => {
    show(SECOND, { next: 'c3' });
    expect(text()).toMatch(/Showing 26\u201350(?! of)/);
    expect(text()).toMatch(/Page 2$/);
  });
});
