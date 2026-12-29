import { Editor } from '@tiptap/core';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { EXTENSIONS } from '../extensions';
import { TablePanel } from '../TablePanel';

let editor: Editor;
const onClose = vi.fn();
const cell = (name: string) => screen.getByRole('button', { name });
/** How many cells each row of the table on the page has. */
const rows = () =>
  editor
    .getJSON()
    .content?.find(({ type }) => type === 'table')
    ?.content?.map(({ content }) => content?.length);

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

it('starts at three by three, and is chosen with the arrow keys', async () => {
  expect(document.activeElement).toBe(cell('3 columns, 3 rows'));
  await userEvent.keyboard('{ArrowRight}{ArrowUp}{ArrowUp}{ArrowUp}');
  expect(document.activeElement).toBe(cell('4 columns, 1 row'));
  await userEvent.keyboard('{Enter}');
  expect(rows()).toEqual([4]);
});

it('closes with Escape and leaves the page as it was', async () => {
  await userEvent.keyboard('{Escape}');
  expect(onClose).toHaveBeenCalledOnce();
  expect(rows()).toBeUndefined();
});
