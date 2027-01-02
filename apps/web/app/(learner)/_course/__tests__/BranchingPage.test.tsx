import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { bookDoc, type Chapter } from '@open-lms/contracts';
import { renderInTheme } from '../../../../test/render';
import { Book } from '../Book';

const chapter = (id: string, title: string, ...to: string[]): Chapter => ({
  id,
  title,
  level: 1,
  content: [],
  ...(to.length > 0 && { choices: to.map((one) => ({ label: `To ${one}`, to: one })) }),
});
const ROUTES = [
  chapter('start', 'A customer calls', 'listen', 'argue'),
  chapter('listen', 'You listen', 'end'),
  chapter('argue', 'You argue', 'listen', 'end'),
  chapter('end', 'The call is over'),
];
const onEnd = vi.fn();
const show = (chapters = ROUTES) =>
  renderInTheme(
    <Book doc={bookDoc(chapters)} pictureAt={() => ''} onEnd={onEnd}>
      Confirm
    </Book>,
  );
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const title = () => screen.getByRole('heading').textContent;
const at = (id: string) => window.history.replaceState(null, '', `/?chapter=${id}`);

beforeEach(() => {
  onEnd.mockReset();
  at('');
});
afterEach(cleanup);

it.each([[['listen', 'end']], [['argue', 'end']], [['argue', 'listen', 'end']]])(
  'is done at the ending, by the route %j',
  (route) => {
    show();
    expect(title()).toBe('A customer calls');
    for (const step of route) {
      expect(onEnd).not.toHaveBeenCalled();
      expect(screen.queryByText('Confirm')).toBeNull();
      press(`To ${step}`);
    }
    expect(title()).toBe('The call is over');
    expect(document.activeElement).toBe(screen.getByRole('heading'));
    expect(onEnd).toHaveBeenCalledOnce();
    expect(screen.getByText('Confirm')).toBeTruthy();
  },
);

it('shows only the choices: no list of chapters, and no arrow keys', () => {
  show();
  expect(screen.queryByText('Contents')).toBeNull();
  expect(screen.getAllByRole('button').map((one) => one.textContent)).toEqual([
    'To listen',
    'To argue',
  ]);
  fireEvent.keyDown(window, { key: 'ArrowRight' });
  expect(title()).toBe('A customer calls');
});

it('goes back the way the reader came, and can start again', () => {
  show();
  press('To argue');
  press('To listen');
  press('Back');
  expect(title()).toBe('You argue');
  press('Back');
  expect(title()).toBe('A customer calls');
  expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  press('To listen');
  press('Start again');
  expect(title()).toBe('A customer calls');
  expect(screen.queryByRole('button', { name: 'Start again' })).toBeNull();
});

it('follows the browser back and forward', () => {
  show();
  press('To argue');
  press('To listen');
  act(() => {
    at('argue');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  expect(title()).toBe('You argue');
  press('Back');
  expect(title()).toBe('A customer calls');
});

it('asks the reader who opened an ending from its address', () => {
  at('end');
  show();
  expect(title()).toBe('The call is over');
  expect(onEnd).not.toHaveBeenCalled();
  expect(screen.getByText('Confirm')).toBeTruthy();
});

it('opens the first chapter for an address that is not there', () => {
  at('gone');
  show();
  expect(title()).toBe('A customer calls');
});

it('lets a reader finish who can reach no ending', () => {
  show([chapter('a', 'One', 'b'), chapter('b', 'Two', 'a'), chapter('c', 'Three')]);
  expect(screen.getByText('Confirm')).toBeTruthy();
  press('To b');
  expect(screen.getByText('Confirm')).toBeTruthy();
  expect(onEnd).not.toHaveBeenCalled();
});

it('prints every chapter', () => {
  show();
  fireEvent(window, new Event('beforeprint'));
  expect(screen.getAllByRole('heading').map((one) => one.textContent)).toEqual(
    ROUTES.map((one) => one.title),
  );
});
