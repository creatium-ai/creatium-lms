import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import type { MenuPage } from '../../_player/package-launch';
import { WithMenu } from '../PackageMenu';

const PAGES = [
  { title: 'Fire', level: 1, url: null },
  { title: 'Alarms', level: 2, url: 'https://pkg.example.org/f/alarms.html' },
  { title: 'Exits', level: 9, url: 'https://pkg.example.org/f/exits.html' },
];
const show = (pages: readonly MenuPage[] = PAGES) =>
  renderInTheme(
    <WithMenu pages={pages}>{(url) => <iframe title="The page" src={url} sandbox="" />}</WithMenu>,
  );
const frame = () => screen.getByTitle('The page');
const line = (name: string) => screen.getByRole('button', { name });

afterEach(cleanup);

it('begins with the first page, and a heading is no page to open', () => {
  show();
  expect(frame().getAttribute('src')).toBe(PAGES[1]?.url);
  expect(line('Alarms').getAttribute('aria-current')).toBe('page');
  const menu = within(screen.getByRole('navigation', { name: 'Pages' }));
  expect(menu.getAllByRole('button')).toHaveLength(2);
  expect(menu.getByText('Fire')).toBeTruthy();
});

it('opens the page that was chosen, and marks it', () => {
  show();
  fireEvent.click(line('Exits'));
  expect(frame().getAttribute('src')).toBe(PAGES[2]?.url);
  expect(line('Exits').getAttribute('aria-current')).toBe('page');
  expect(line('Alarms').getAttribute('aria-current')).toBeNull();
});

const HANDOUT = {
  title: 'Handout',
  level: 1,
  url: 'https://pkg.example.org/f/handout.pdf',
  newTab: true,
} as const;

it('opens a page that no frame can show in a new tab, says so, and leaves the frame as it is', () => {
  show([...PAGES, HANDOUT]);
  const before = frame();
  const link = screen.getByRole('link', { name: 'Handout Opens in a new tab' });
  expect(link.getAttribute('href')).toBe(HANDOUT.url);
  expect(link.getAttribute('target')).toBe('_blank');
  expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  fireEvent.click(link);
  expect(frame()).toBe(before);
  expect(line('Alarms').getAttribute('aria-current')).toBe('page');
});

it('draws no empty frame when the first page is one of those', () => {
  show([HANDOUT, ...PAGES]);
  expect(screen.queryByTitle('The page')).toBeNull();
  const open = screen.getByRole('link', { name: 'Open Handout' });
  expect([open.getAttribute('href'), open.getAttribute('target')]).toEqual([HANDOUT.url, '_blank']);
  fireEvent.click(line('Alarms'));
  expect(frame().getAttribute('src')).toBe(PAGES[1]?.url);
  expect(screen.queryByRole('link', { name: 'Open Handout' })).toBeNull();
});

it('opens a page anew when it is chosen again, as a link in it may have led elsewhere', () => {
  show();
  const before = frame();
  fireEvent.click(line('Alarms'));
  expect(frame()).not.toBe(before);
  expect(frame().getAttribute('src')).toBe(PAGES[1]?.url);
});
