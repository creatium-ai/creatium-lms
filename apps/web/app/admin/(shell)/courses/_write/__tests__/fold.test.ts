import type { PageBlock } from '@open-lms/contracts';
import { Editor } from '@tiptap/core';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanDoc } from '../clean-doc';
import { EXTENSIONS } from '../extensions';
import { putFold } from '../put';

let editor: Editor;
const open = (...content: PageBlock[]) => {
  editor = new Editor({ extensions: EXTENSIONS, content: { type: 'doc', content } });
};
const kept = () => cleanDoc(editor.getJSON()).content;
const write = (text: string) => editor.view.dispatch(editor.state.tr.insertText(text));
const box = () => editor.view.dom.querySelector('[data-type="details"]');
const isOpen = () => box()?.classList.contains('is-open') ?? false;
const line = (text: string): PageBlock => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});
const fold = (title: string, text: string): PageBlock => ({
  type: 'details',
  content: [
    { type: 'detailsSummary', content: [{ type: 'text', text: title }] },
    { type: 'detailsContent', content: [line(text) as never] },
  ],
});
afterEach(() => editor.destroy());

it('takes a title, then what is in it, then goes on below', async () => {
  open();
  putFold(editor);
  await vi.waitFor(() => expect(isOpen()).toBe(true));
  write('It costs too much');
  editor.commands.keyboardShortcut('Enter');
  write('Ask what they compare it with.');
  editor.commands.keyboardShortcut('Enter');
  editor.commands.keyboardShortcut('Enter');
  write('After');
  expect(kept()).toEqual([
    fold('It costs too much', 'Ask what they compare it with.'),
    line('After'),
  ]);
});

it('shows what is in a fold-out that was there before, and changes nothing on the page', async () => {
  open(fold('Title', 'Words'));
  const before = editor.getJSON();
  await vi.waitFor(() => expect(isOpen()).toBe(true));
  expect(box()?.querySelector('[data-type="detailsContent"]')?.hasAttribute('hidden')).toBe(false);
  box()?.querySelector('button')?.click();
  expect(isOpen()).toBe(false);
  expect(editor.getJSON()).toEqual(before);
});
