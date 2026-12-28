import { cleanup, render, screen } from '@testing-library/react';
import { act, useCallback, useRef, type JSX } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { useFocusKept } from '../useFocusKept';

let saved: () => void;

interface ListProps {
  rows: readonly string[];
  asking?: boolean;
}

function List({ rows, asking = false }: ListProps): JSX.Element {
  const list = useRef<HTMLUListElement>(null);
  saved = useFocusKept({ shown: rows, asking, list: useCallback(() => list.current, []) });
  return (
    <>
      <ul ref={list} tabIndex={-1}>
        {rows.map((row) => (
          <li key={row}>
            <button>{row}</button>
          </li>
        ))}
      </ul>
      <button>Elsewhere</button>
    </>
  );
}

const button = (name: string) => screen.getByRole('button', { name });
const focused = () => document.activeElement;

afterEach(cleanup);

describe('the focus after a change to a row', () => {
  it('goes to the list when the row is gone', () => {
    const { rerender } = render(<List rows={['One', 'Two']} />);
    act(() => button('One').focus());
    saved();
    rerender(<List rows={['Two']} />);
    expect(focused()).toBe(screen.getByRole('list'));
  });

  it('waits until the question is closed', () => {
    const { rerender } = render(<List rows={['One', 'Two']} asking />);
    saved();
    rerender(<List rows={['Two']} asking />);
    expect(focused()).toBe(document.body);
    rerender(<List rows={['Two']} />);
    expect(focused()).toBe(screen.getByRole('list'));
  });

  it('stays on a row that is still there, and is not taken by a later read', () => {
    const { rerender } = render(<List rows={['One', 'Two']} />);
    act(() => button('One').focus());
    saved();
    rerender(<List rows={['One', 'Two', 'Three']} />);
    expect(focused()).toBe(button('One'));
    act(() => button('One').blur());
    rerender(<List rows={['Two']} />);
    expect(focused()).toBe(document.body);
  });

  it('stays where somebody has moved it meanwhile', () => {
    const { rerender } = render(<List rows={['One', 'Two']} />);
    saved();
    act(() => button('Elsewhere').focus());
    rerender(<List rows={['Two']} />);
    expect(focused()).toBe(button('Elsewhere'));
  });

  it('is left alone when nothing was changed here', () => {
    const { rerender } = render(<List rows={['One', 'Two']} />);
    rerender(<List rows={['Two']} />);
    expect(focused()).toBe(document.body);
  });
});
