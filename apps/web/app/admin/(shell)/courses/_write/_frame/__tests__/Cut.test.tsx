import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { copy } from '../clipboard';
import { openEditor } from './openEditor';

const cut = () => screen.getByRole('menuitem', { name: 'Cut' });

it('copies selected text and cuts only after a successful write', async () => {
  const user = userEvent.setup();
  vi.stubGlobal('ClipboardItem', undefined);
  const { body, editor, select } = await openEditor();
  const copyItem = () => screen.getByRole('menuitem', { name: 'Copy' });
  fireEvent.contextMenu(body);
  expect(cut().getAttribute('aria-disabled')).toBe('true');
  expect(copyItem().getAttribute('aria-disabled')).toBe('true');
  await user.keyboard('{Escape}');
  select(9, 12);
  fireEvent.contextMenu(body);
  await user.click(copyItem());
  expect(await navigator.clipboard.readText()).toBe('six');
  expect(editor.getText()).toBe('One two six');
  const write = vi.spyOn(navigator.clipboard, 'writeText');
  write.mockRejectedValueOnce(new Error('Denied'));
  fireEvent.contextMenu(body);
  await user.click(cut());
  expect(editor.getText()).toBe('One two six');
  fireEvent.contextMenu(body);
  await user.click(cut());
  expect(editor.getText()).toBe('One two ');
});

it('leaves long presses to the browser even on a device with a mouse', async () => {
  const { body } = await openEditor(true);
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'pointerType', { value: 'touch' });
  expect(fireEvent(body, event)).toBe(true);
  expect(screen.queryByRole('menu')).toBeNull();
  expect(fireEvent.contextMenu(body)).toBe(false);
});

it('disables Cut for a selection containing a SCORM package', async () => {
  const { editor, body, select } = await openEditor();
  act(() => {
    editor.commands.setContent({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'One' }] },
        { type: 'package' },
      ],
    });
    editor.commands.selectAll();
  });
  const before = editor.state.doc;
  fireEvent.contextMenu(body);
  expect(cut().getAttribute('aria-disabled')).toBe('true');
  expect(screen.getByRole('menuitem', { name: 'Copy' }).getAttribute('aria-disabled')).toBeNull();
  await userEvent.keyboard('{Escape}');
  await copy(editor, true);
  expect(editor.state.doc).toBe(before);
  expect(fireEvent.cut(body)).toBe(false);
  select(1, 4);
  fireEvent.contextMenu(body);
  expect(cut().getAttribute('aria-disabled')).toBeNull();
});

type TextRange = { from: number; to: number };

it.each([
  ['whole paragraph', '<p>Keep</p>', { from: 1, to: 5 }],
  ['range across paragraphs', '<p>One</p><p>Two</p>', { from: 2, to: 8 }],
  ['line break', '<p>One<br>Two</p>', { from: 2, to: 7 }],
  ['marked word', '<p>Keep <strong>this</strong></p>', { from: 6, to: 10 }],
  ['picture', '<p>Before</p><figure data-picture="00000000-0000-0000-0000-000000000001"></figure>'],
  ['table', '<table><tr><td>Keep</td></tr></table>'],
  ['footnote', '<p>Words<sup data-note="Source"></sup></p>'],
  ['link', '<p><a href="https://example.org">Keep</a></p>'],
  ['superscript', '<p>Area in m<sup>2</sup></p>'],
])('keeps a %s when Cut can only write text', async (_, html, range?: TextRange) => {
  const user = userEvent.setup();
  vi.stubGlobal('ClipboardItem', undefined);
  const write = vi.spyOn(navigator.clipboard, 'writeText');
  const { body, editor } = await openEditor();
  act(() => {
    editor.commands.setContent(html);
    if (range) {
      editor.commands.setTextSelection(range);
    } else {
      editor.commands.selectAll();
    }
  });
  const before = editor.state.doc;
  fireEvent.contextMenu(body);
  await user.click(cut());
  expect(editor.state.doc).toBe(before);
  expect(write).not.toHaveBeenCalled();
  expect(screen.getByRole('alert').textContent).toBe('Use Ctrl+X.');
});

it('uses the Mac shortcut when clipboard access fails', async () => {
  const user = userEvent.setup();
  vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue('MacIntel');
  vi.stubGlobal('ClipboardItem', undefined);
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('Denied'));
  const { body, select } = await openEditor();
  select(9, 12);
  fireEvent.contextMenu(body);
  await user.click(cut());
  expect(screen.getByRole('alert').textContent).toBe('Use Cmd+X.');
});
