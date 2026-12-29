import type { Editor } from '@tiptap/core';
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { AddMenu } from '../AddMenu';
import type { AddMenuState } from '../useAddMenu';

vi.mock('../TableTools', () => ({
  TableTools: ({ top }: { top: number }) => <div role="toolbar" style={{ top }} />,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('remeasures the same line and places its tools in sheet coordinates after zooming', () => {
  const sheet = document.createElement('div');
  const line = document.createElement('p');
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(sheet);
  Object.defineProperty(sheet, 'offsetWidth', { value: 800 });
  const editor = {
    view: { dom: sheet, nodeDOM: () => line },
    on: vi.fn(),
    off: vi.fn(),
  } as unknown as Editor;
  const menu = {
    line: { at: 7, isOpen: true, isTable: true },
    way: 'slash',
    names: [],
    id: 'sample',
    at: 0,
  } as unknown as AddMenuState;
  const view = (zoom: number) => <AddMenu editor={editor} menu={menu} zoom={zoom} />;
  const measure = (scale: number, top: number) => {
    sheet.getBoundingClientRect = () => new DOMRect(0, 150, 800 * scale, 1000 * scale);
    line.getBoundingClientRect = () => new DOMRect(0, 150 + top * scale, 650 * scale, 30 * scale);
  };
  measure(1, 800);
  const { container, rerender } = renderInTheme(view(1));
  const plus = container.querySelector<HTMLElement>('button[aria-hidden="true"]');
  expect(plus?.style.top).toBe('815px');
  for (const [zoom, top] of [
    [1.2, 850],
    [0.8, 750],
    [1, 800],
  ] as const) {
    measure(zoom, top);
    rerender(view(zoom));
    expect(plus?.style.top).toBe(top + 15 + 'px');
    expect(screen.getByRole('listbox').style.top).toBe(top + 38 + 'px');
    expect(screen.getByRole('toolbar').style.top).toBe(top + 36 + 'px');
  }
});

it('keeps the tools under a table that grows on a page that does not', () => {
  const sheet = document.createElement('div');
  const heard = new Set<() => void>();
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(sheet);
  Object.defineProperty(sheet, 'offsetWidth', { value: 800 });
  sheet.getBoundingClientRect = () => new DOMRect(0, 150, 800, 414);
  const block = (tag: string, height: number) => {
    const made = document.createElement(tag);
    made.getBoundingClientRect = () => new DOMRect(0, 200, 650, height);
    return made;
  };
  let here = block('p', 30);
  const editor = {
    view: { dom: sheet, nodeDOM: () => here },
    on: (_: string, hear: () => void) => heard.add(hear),
    off: (_: string, hear: () => void) => heard.delete(hear),
  } as unknown as Editor;
  const menu = {
    line: { at: 7, isOpen: false, isTable: true },
    way: null,
    names: [],
    id: 'sample',
    at: 0,
  } as unknown as AddMenuState;
  const { unmount } = renderInTheme(<AddMenu editor={editor} menu={menu} zoom={1} />);
  const change = (tag: string, height: number) =>
    act(() => {
      here = block(tag, height);
      heard.forEach((hear) => hear());
    });
  change('div', 137);
  expect(screen.getByRole('toolbar').style.top).toBe('193px');
  change('div', 183);
  expect(screen.getByRole('toolbar').style.top).toBe('239px');
  unmount();
  expect(heard.size).toBe(0);
});
