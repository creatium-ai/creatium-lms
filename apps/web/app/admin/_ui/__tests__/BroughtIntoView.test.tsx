import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BroughtIntoView } from '../BroughtIntoView';

const scrollIntoView = vi.fn<(options?: boolean | ScrollIntoViewOptions) => void>();
const FIRST = { said: 'first' };
const shown = (message: object) => (
  <BroughtIntoView message={message}>
    <p role="alert">Not saved.</p>
  </BroughtIntoView>
);

beforeEach(() => {
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('a message brought into view', () => {
  it('is scrolled to when it appears, at once and no further than needed', () => {
    render(shown(FIRST));
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({
      block: 'nearest',
      behavior: 'instant',
    });
  });

  it('leaves the page where it is when the same one is drawn again', () => {
    const { rerender } = render(shown(FIRST));
    rerender(shown(FIRST));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('is scrolled to again when it is a new one', () => {
    const { rerender } = render(shown(FIRST));
    rerender(shown({ said: 'first' }));
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });

  it('does not take the focus, and is still announced', () => {
    render(shown(FIRST));
    expect(document.activeElement).toBe(document.body);
    expect(screen.getByRole('alert').textContent).toBe('Not saved.');
  });
});
