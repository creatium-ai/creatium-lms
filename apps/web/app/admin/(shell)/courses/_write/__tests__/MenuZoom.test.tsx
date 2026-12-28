import type { Editor } from '@tiptap/core';
import { cleanup, screen } from '@testing-library/react';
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
