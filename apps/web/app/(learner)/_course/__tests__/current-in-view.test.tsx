import { cleanup, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useCurrentInView } from '../use-current-in-view';

const LIST_HEIGHT = 300;
const ROW_HEIGHT = 40;
const ROW_TOP = 1000;
/** The open row in the middle of the list. */
const CENTERED = ROW_TOP - (LIST_HEIGHT - ROW_HEIGHT) / 2;

function List({ opened, startsAt = 0 }: { opened?: boolean; startsAt?: number }) {
  const list = useRef<HTMLDivElement>(null);
  useCurrentInView(list, opened);
  const place = (element: HTMLDivElement | null) => {
    if (element && !list.current) {
      element.scrollTop = startsAt;
    }
    list.current = element;
  };
  return (
    <div ref={place} data-testid="list">
      <p aria-current="page">Lesson 95</p>
    </div>
  );
}

const place = () => screen.getByTestId('list').scrollTop;

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(LIST_HEIGHT);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(ROW_HEIGHT);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const top = this.tagName === 'P' ? ROW_TOP - (this.parentElement?.scrollTop ?? 0) : 0;
    return { top } as DOMRect;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('starts a list beside the player where the open lesson shows', () => {
  render(<List />);
  expect(place()).toBe(CENTERED);
});

it.each([1, 2000])('leaves a list alone that was scrolled to %i while the page loaded', (at) => {
  render(<List startsAt={at} />);
  expect(place()).toBe(at);
});

it.each([0, 2000])('shows the open lesson each time a list opens, from %i', (at) => {
  const { rerender } = render(<List opened={false} startsAt={at} />);
  expect(place()).toBe(at);
  rerender(<List opened startsAt={at} />);
  expect(place()).toBe(CENTERED);
});
