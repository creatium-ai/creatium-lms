import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { WithMenu } from '../PackageMenu';

const PAGES = [
  { title: 'Fire', level: 1, url: null },
  { title: 'Alarms', level: 2, url: 'https://pkg.example.org/f/alarms.html' },
  { title: 'Exits', level: 9, url: 'https://pkg.example.org/f/exits.html' },
];
const show = () =>
  renderInTheme(
    <WithMenu pages={PAGES}>{(url) => <iframe title="The page" src={url} sandbox="" />}</WithMenu>,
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

it('opens a page anew when it is chosen again, as a link in it may have led elsewhere', () => {
  show();
  const before = frame();
  fireEvent.click(line('Alarms'));
  expect(frame()).not.toBe(before);
  expect(frame().getAttribute('src')).toBe(PAGES[1]?.url);
});
