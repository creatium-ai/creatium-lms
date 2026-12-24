import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { CardPages } from '../CardPages';

afterEach(cleanup);

const cards = (count: number) =>
  Array.from({ length: count }, (_, index) => <li key={index}>{index + 1}</li>);
const show = (count: number, start?: number) =>
  render(<CardPages label="Modules" cards={cards(count)} start={start} />);
const shown = () => screen.getAllByRole('listitem').map((card) => card.textContent);
const arrow = (name: string) => screen.getByRole('button', { name });
const isOff = (name: string) => arrow(name).getAttribute('aria-disabled') === 'true';

it('has no arrows while one page holds them all', () => {
  show(4);
  expect(shown()).toHaveLength(4);
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.queryByRole('status')).toBeNull();
});

it('goes to the last page and back, four at a time', () => {
  show(9);
  expect([isOff('Previous'), isOff('Next')]).toEqual([true, false]);
  fireEvent.click(arrow('Next'));
  expect(shown()).toEqual(['5', '6', '7', '8']);
  fireEvent.click(arrow('Next'));
  fireEvent.click(arrow('Next'));
  expect(shown()).toEqual(['9']);
  expect(screen.getByRole('status').textContent).toBe('3 of 3');
  expect([isOff('Previous'), isOff('Next')]).toEqual([false, true]);
  fireEvent.click(arrow('Previous'));
  expect(shown()).toEqual(['5', '6', '7', '8']);
});

it('opens on the page with the card to start at', () => {
  show(9, 5);
  expect(shown()).toEqual(['5', '6', '7', '8']);
});

it('shows no empty page when the list got shorter', () => {
  const { rerender } = show(9, 8);
  rerender(<CardPages label="Modules" cards={cards(1)} />);
  expect(shown()).toEqual(['1']);
  expect(screen.queryByRole('status')).toBeNull();
});
