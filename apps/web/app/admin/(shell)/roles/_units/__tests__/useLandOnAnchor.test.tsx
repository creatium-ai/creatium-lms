import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLandOnAnchor } from '../useLandOnAnchor';

const scrolled = vi.fn();
function Part() {
  useLandOnAnchor('the-part');
  return <div id="the-part" />;
}
function open(hash: string, at = 0): void {
  Element.prototype.scrollIntoView = scrolled;
  window.location.hash = hash;
  Object.defineProperty(window, 'scrollY', { configurable: true, value: at });
  render(<Part />);
}

afterEach(() => {
  cleanup();
  scrolled.mockReset();
  window.location.hash = '';
});

describe('a part of the page whose address was opened', () => {
  it('is brought into view, where the page stayed at the top', () => {
    open('#the-part');
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the address names no part', '', 0],
    ['the address names another part', '#another', 0],
    ['the person has scrolled already', '#the-part', 40],
  ])('is left alone when %s', (_case, hash, at) => {
    open(hash, at);
    expect(scrolled).not.toHaveBeenCalled();
  });
});
