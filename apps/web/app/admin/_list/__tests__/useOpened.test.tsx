import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useOpened } from '../useOpened';

const LIST = '/admin/list?q=a';
function List({ asked, open }: { asked?: object; open: (item: object) => void }) {
  useOpened(asked, LIST, open);
  return null;
}
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

it('opens what was asked for once, and again when it is asked for again', () => {
  window.history.replaceState(null, '', '/admin/list?open=1');
  const open = vi.fn();
  const one = {};
  const { rerender } = render(<List asked={one} open={open} />);
  rerender(<List asked={one} open={open} />);
  expect(open.mock.calls).toEqual([[one]]);
  expect(window.location.pathname + window.location.search).toBe(LIST);
  rerender(<List open={open} />);
  rerender(<List asked={{}} open={open} />);
  expect(open).toHaveBeenCalledTimes(2);
});

it('leaves the address alone when nothing was asked for', () => {
  window.history.replaceState(null, '', '/admin/list?q=b');
  render(<List open={vi.fn()} />);
  expect(window.location.search).toBe('?q=b');
});
