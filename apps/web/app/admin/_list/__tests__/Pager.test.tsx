import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { Pager, type PagerProps } from '../Pager';
import type { PagerNumbers } from '../PageNumbers';

afterEach(cleanup);

const pager = (over: Partial<PagerProps> = {}): PagerProps => ({
  label: 'Pages of people',
  countText: '25 people on this page',
  onFirstPage: false,
  previous: { known: true, after: null },
  next: 'next-page',
  pending: false,
  paging: null,
  onPage: vi.fn(),
  ...over,
});
const heights = (): string[] =>
  screen.getAllByRole('button').map((button) => getComputedStyle(button).height);

describe('the pager of a list', () => {
  it('draws Previous and Next at the usual size', () => {
    renderInTheme(<Pager {...pager()} />);

    expect(heights()).toEqual(['40px', '40px']);
  });

  it('draws them at touch size where the list asks for it', () => {
    renderInTheme(<Pager {...pager({ touch: true })} />);

    expect(heights()).toEqual(['48px', '48px']);
  });

  it('goes to the page a button names', () => {
    const onPage = vi.fn();
    renderInTheme(<Pager {...pager({ touch: true, onPage })} />);

    screen.getByRole('button', { name: 'Next' }).click();

    expect(onPage).toHaveBeenCalledWith('next', 'next-page');
  });
});

describe('the pager of a list with page numbers', () => {
  const place = { page: 1, total: 144, from: 1, to: 50 };
  const numbers = (over: Partial<PagerNumbers> = {}): PagerNumbers => ({
    place,
    size: 50,
    onSize: vi.fn(),
    ...over,
  });
  const show = (over: Partial<PagerProps> = {}, its: Partial<PagerNumbers> = {}) => {
    const props = pager({ onFirstPage: true, numbers: numbers(its), ...over });
    renderInTheme(<Pager {...props} />);
    return screen.getByRole('navigation', { name: 'Pages of people' });
  };
  const button = (name: string) => screen.getByRole('button', { name });

  it('says which rows these are, of how many, and on which page', () => {
    const nav = show();
    expect(nav.textContent).toContain('Showing 1\u201350 of 144');
    expect(nav.textContent).toContain('Page 1 of 3');
    expect(button('Previous page').hasAttribute('disabled')).toBe(true);
  });

  it('works without a total: the size, both ways, and the rows shown', async () => {
    const onPage = vi.fn();
    const onSize = vi.fn();
    const nav = show(
      { onFirstPage: false, previous: { known: true, after: 'c1' }, onPage },
      { place: { page: 3, total: null, from: 101, to: 150 }, onSize },
    );
    expect(nav.textContent).toContain('Showing 101\u2013150');
    expect(nav.textContent).not.toContain(' of ');
    expect(nav.textContent).toMatch(/Page 3$/);
    await userEvent.click(button('Next page'));
    expect(onPage).toHaveBeenLastCalledWith('next', 'next-page');
    await userEvent.click(button('Previous page'));
    expect(onPage).toHaveBeenLastCalledWith('back', 'c1');
    await userEvent.click(screen.getByRole('combobox', { name: 'Rows per page' }));
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      '25',
      '50',
      '100',
    ]);
    await userEvent.click(screen.getByRole('option', { name: '25' }));
    expect(onSize).toHaveBeenCalledExactlyOnceWith(25);
    expect(onPage).toHaveBeenCalledTimes(2);
  });

  it('says that the way back is to the first page when the page before is not known', () => {
    const onPage = vi.fn();
    const middle = { page: 3, total: 400, from: 101, to: 150 };
    show({ onFirstPage: false, previous: { known: false }, onPage }, { place: middle });
    button('First page').click();
    expect(onPage).toHaveBeenCalledWith('back', null);
  });

  it('has nothing to choose when everything fits the smallest page', () => {
    const all = { page: 1, total: 18, from: 1, to: 18 };
    const nav = show({ next: null }, { place: all });
    expect(nav.textContent).toBe('Showing 1\u201318 of 18');
    cleanup();
    show({ next: null }, { place: { ...all, total: 80, to: 80 }, size: 100 });
    expect(screen.getByRole('combobox', { name: 'Rows per page' })).toBeTruthy();
  });

  it('is as before for a link that does not say which page it is', () => {
    const nav = show({ onFirstPage: false }, { place: null });
    expect(nav.textContent).toContain('25 people on this page');
    expect(button('Next')).toBeTruthy();
  });
});
