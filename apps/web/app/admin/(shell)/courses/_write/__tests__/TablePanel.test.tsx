import { Editor } from '@tiptap/core';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { EXTENSIONS } from '../extensions';
import { TablePanel } from '../TablePanel';
import { WRITE_COPY as C } from '../write-copy';

let editor: Editor;
const onClose = vi.fn();
const cell = (name: string) => screen.getByRole('button', { name });
/** How many cells each row of the table on the page has. */
const rows = () => [...editor.view.dom.querySelectorAll('tr')].map(({ cells }) => cells.length);

beforeEach(() => {
  onClose.mockReset();
  editor = new Editor({ extensions: EXTENSIONS, content: '<p>Before</p>' });
  document.body.append(editor.view.dom);
  editor.commands.setTextSelection(4);
  renderInTheme(<TablePanel editor={editor} onClose={onClose} />);
});
afterEach(() => {
  cleanup();
  editor.view.dom.remove();
  editor.destroy();
});

it('puts a table of the size that is pressed, with a row of headings', async () => {
  await userEvent.hover(cell('5 columns, 2 rows'));
  expect(screen.getByText('5 × 2')).toBeTruthy();
  await userEvent.click(cell('5 columns, 2 rows'));
  expect(rows()).toEqual([5, 5]);
  const inRows = [...editor.view.dom.querySelectorAll('tr')].map((row) => row.cells[0]?.tagName);
  expect(inRows).toEqual(['TH', 'TD']);
  expect(onClose).toHaveBeenCalledOnce();
});

it('marks the size that is pointed at, and Enter gives that one', async () => {
  await userEvent.hover(cell('5 columns, 2 rows'));
  const marked = [...document.querySelectorAll('[data-in="true"]')].map((one) =>
    one.getAttribute('aria-label'),
  );
  const row = (rows: string) =>
    ['1 column', '2 columns', '3 columns', '4 columns', '5 columns'].map(
      (one) => `${one}, ${rows}`,
    );
  expect(marked).toEqual([...row('1 row'), ...row('2 rows')]);
  await userEvent.keyboard('{Enter}');
  expect(rows()).toEqual([5, 5]);
});

it('keeps its size when it opens under a mouse that does not move', () => {
  fireEvent.pointerOver(cell('7 columns, 5 rows'));
  expect(screen.getByText('3 × 3')).toBeTruthy();
  expect(document.activeElement).toBe(cell('3 columns, 3 rows'));
});

it('offers up to 8 by 6, with one stop for the Tab key', () => {
  const cells = screen.getAllByRole('button', { name: /column/ });
  expect(cells).toHaveLength(48);
  expect(cells.at(-1)).toBe(cell('8 columns, 6 rows'));
  expect(cells.filter(({ tabIndex }) => tabIndex === 0)).toEqual([cell('3 columns, 3 rows')]);
});

it('starts at three by three, and is chosen with the arrow keys', async () => {
  expect(document.activeElement).toBe(cell('3 columns, 3 rows'));
  await userEvent.keyboard('{ArrowRight}{ArrowUp}{ArrowUp}{ArrowUp}');
  expect(document.activeElement).toBe(cell('4 columns, 1 row'));
  await userEvent.keyboard('{Enter}');
  expect(rows()).toEqual([4]);
});

it('marks the cells in high contrast mode too, which takes other colors away', () => {
  const inHighContrast = [...document.styleSheets]
    .flatMap(({ cssRules }) => [...cssRules])
    .filter((rule) => rule instanceof CSSMediaRule)
    .filter(({ media }) => media.mediaText.includes('forced-colors: active'))
    .flatMap(({ cssRules }) => [...cssRules])
    .filter((rule) => rule instanceof CSSStyleRule);
  const isMarked = (one: Element) =>
    inHighContrast.some(
      ({ cssText, selectorText }) => cssText.includes('Highlight') && one.matches(selectorText),
    );
  expect(isMarked(cell('3 columns, 3 rows'))).toBe(true);
  expect(isMarked(cell('4 columns, 3 rows'))).toBe(false);
});

it('closes with Escape and leaves the page as it was', async () => {
  await userEvent.keyboard('{Escape}');
  expect(onClose).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(editor.view.dom);
  expect(rows()).toEqual([]);
});

it('closes with its button', async () => {
  await userEvent.click(cell(C.close));
  expect(onClose).toHaveBeenCalledOnce();
  expect(rows()).toEqual([]);
});
