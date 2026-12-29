import { Blob } from 'node:buffer';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { openEditor } from './openEditor';

const item = (name: string) => screen.getByRole('menuitem', { name });
const open = (body: HTMLElement) => expect(fireEvent.contextMenu(body)).toBe(false);

function clipboard() {
  const user = userEvent.setup();
  vi.stubGlobal(
    'DataTransfer',
    class {
      files = [];
      data = new Map();
      setData(type: string, value: string) {
        this.data.set(type, value);
      }
      getData(type: string) {
        return this.data.get(type) ?? '';
      }
    },
  );
  vi.stubGlobal(
    'ClipboardEvent',
    class extends Event {
      clipboardData: DataTransfer | null;
      constructor(type: string, init: ClipboardEventInit = {}) {
        super(type);
        this.clipboardData = init.clipboardData ?? null;
      }
    },
  );
  return user;
}

it('keeps Shift+right click native and supports menu keys, arrows, Escape and Link', async () => {
  const { body, select } = await openEditor();
  expect(fireEvent.contextMenu(body, { shiftKey: true })).toBe(true);
  expect(screen.queryByRole('menu')).toBeNull();
  select(1, 4);
  expect(fireEvent.keyDown(body, { key: 'F10', shiftKey: true })).toBe(false);
  expect(screen.getAllByRole('menuitem').map((el) => el.textContent)).toEqual([
    'Cut',
    'Copy',
    'Paste',
    'Paste without formatting',
    'Link',
  ]);
  expect(document.activeElement).toBe(item('Cut'));
  await userEvent.keyboard('{ArrowDown}');
  expect(document.activeElement).toBe(item('Copy'));
  await userEvent.keyboard('{Escape}');
  expect(document.activeElement).toBe(body);
  expect(screen.queryByRole('menu')).toBeNull();
  fireEvent.keyDown(body, { key: 'ContextMenu' });
  await userEvent.click(item('Link'));
  expect(screen.getByRole('textbox', { name: 'Link address' })).toBeTruthy();
});

it('copies selected text and cuts only after a successful write', async () => {
  const user = clipboard();
  const { body, editor, select } = await openEditor();
  open(body);
  expect(item('Cut').getAttribute('aria-disabled')).toBe('true');
  expect(item('Copy').getAttribute('aria-disabled')).toBe('true');
  await user.keyboard('{Escape}');
  select(9, 12);
  open(body);
  await user.click(item('Copy'));
  expect(await navigator.clipboard.readText()).toBe('six');
  expect(editor.getText()).toBe('One two six');
  const write = vi.spyOn(navigator.clipboard, 'writeText');
  write.mockRejectedValueOnce(new Error('Denied'));
  open(body);
  await user.click(item('Cut'));
  expect(editor.getText()).toBe('One two six');
  open(body);
  await user.click(item('Cut'));
  expect(editor.getText()).toBe('One two ');
});

it('cuts and pastes merged cells containing just an equation or a footnote', async () => {
  const user = clipboard();
  vi.stubGlobal('Blob', Blob);
  vi.stubGlobal(
    'ClipboardItem',
    class {
      constructor(private data: Record<string, Blob>) {}
      get types() {
        return Object.keys(this.data);
      }
      async getType(type: string) {
        return this.data[type];
      }
    },
  );
  const { editor, body } = await openEditor();
  act(() => {
    editor.commands.setContent(
      '<table><tr><td rowspan="2"><p><span data-tex="x^2"></span></p></td>' +
        '<td colspan="2"><p><sup data-note="Source"></sup></p></td></tr>' +
        '<tr><td>A</td><td>B</td></tr></table>',
    );
    editor.commands.selectAll();
  });
  const table = editor.getJSON().content![0];
  open(body);
  await user.click(item('Cut'));
  expect(body.querySelector('table')).toBeNull();
  open(body);
  await user.click(item('Paste'));
  expect(editor.getJSON().content![0]).toEqual(table);
});

it('cleans rich paste through the page editor and pastes plain text literally', async () => {
  const user = clipboard();
  const { body, editor, select } = await openEditor();
  const html = '<b id="docs-internal-guid-1">Safe <em>text</em></b><img src="other">';
  const rich = { types: ['text/html'], getType: async () => ({ text: async () => html }) };
  vi.spyOn(navigator.clipboard, 'read').mockResolvedValue([rich as unknown as ClipboardItem]);
  select(9, 12);
  open(body);
  await user.click(item('Paste'));
  expect(editor.getText()).toBe('One two Safe text');
  expect(body.querySelector('strong')?.textContent).toBe('One');
  expect(body.querySelector('img')).toBeNull();
  expect(body.querySelectorAll('em')[1]?.textContent).toBe('text');
  vi.spyOn(navigator.clipboard, 'readText').mockResolvedValue('<b>Plain</b>');
  open(body);
  await user.click(item('Paste without formatting'));
  expect(editor.getText()).toContain('<b>Plain</b>');
});

it.each([
  ['Paste', 'Use Ctrl+V.'],
  ['Paste without formatting', 'Use Ctrl+Shift+V.'],
])('explains a refused %s', async (name, hint) => {
  const user = clipboard();
  const { editor, body } = await openEditor();
  vi.spyOn(navigator.clipboard, 'readText').mockRejectedValue(new Error('Denied'));
  vi.spyOn(navigator.clipboard, 'read').mockRejectedValue(new Error('Denied'));
  open(body);
  await user.click(item(name));
  expect((await screen.findByRole('alert')).textContent).toBe(hint);
  expect(editor.getText()).toBe('One two six');
  expect(document.activeElement).toBe(body);
});

it('avoids a stale paste if editing stops while the browser asks', async () => {
  const user = clipboard();
  const { editor, body } = await openEditor();
  let allow!: (text: string) => void;
  vi.spyOn(navigator.clipboard, 'readText').mockReturnValue(
    new Promise((resolve) => {
      allow = resolve;
    }),
  );
  open(body);
  await user.click(item('Paste without formatting'));
  act(() => editor.setEditable(false));
  await act(async () => allow('Late'));
  expect(editor.getText()).toBe('One two six');
});

it.each([
  [50, 1],
  [350, 12],
])('clears the selection at the nearest end on empty paper at y=%i', async (clientY, pos) => {
  const { editor, body, select } = await openEditor();
  select(1, 12);
  vi.spyOn(body, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 400, 200));
  vi.spyOn(editor.view, 'posAtCoords').mockReturnValue(null);
  fireEvent.contextMenu(body.closest('[data-lesson-sheet]')!, { clientX: 150, clientY });
  expect(editor.state.selection).toMatchObject({ from: pos, to: pos });
  expect(item('Cut').getAttribute('aria-disabled')).toBe('true');
});

it('moves into the clicked cell and reuses table actions and limits', async () => {
  const { editor, body, select } = await openEditor();
  act(() => {
    editor.commands.setContent(
      '<p>Before</p><table><tr><td rowspan="2">Both</td><td>A</td></tr><tr><td>B</td></tr></table>',
    );
  });
  select(1);
  const cell = body.querySelector('td')!;
  const pos = editor.view.posAtDOM(cell.querySelector('p')!, 0);
  vi.spyOn(editor.view, 'posAtCoords').mockReturnValue({ pos, inside: pos - 1, affinity: 0 });
  fireEvent.contextMenu(cell, { clientX: 160, clientY: 300 });
  expect(item('Remove row').getAttribute('aria-disabled')).toBe('true');
  expect(item('Remove column').getAttribute('aria-disabled')).toBeNull();
  expect(item('Add row')).toBeTruthy();
  await userEvent.click(item('Add column'));
  await waitFor(() => expect(body.querySelectorAll('td')).toHaveLength(5));
});
