import { Editor } from '@tiptap/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanDoc } from '../clean-doc';
import { EXTENSIONS } from '../extensions';
import { putBlock } from '../put-block';

const picture = (last: string) => ({
  type: 'image',
  attrs: { pictureId: `9b2e6a55-4d0e-9d55-8d0d-5f8f6a0100${last}`, alt: '' },
});
const video = { type: 'video', attrs: { url: 'https://youtu.be/abc123DEF45' } };
const line = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

let editor: Editor;
const open = (content: string | null) => new Editor({ extensions: EXTENSIONS, content });
const kept = () => cleanDoc(editor.getJSON()).content;
const type = (text: string) => editor.view.dispatch(editor.state.tr.insertText(text));

beforeEach(() => {
  editor = open(null);
});
afterEach(() => editor.destroy());

it('keeps each picture and video when another is added after it', () => {
  for (const block of [picture('01'), video, picture('02')]) {
    putBlock(editor, block);
  }
  expect(kept()).toEqual([picture('01'), video, picture('02')]);
});

it('writes below a new video, and not in its place', () => {
  putBlock(editor, video);
  type('After');
  expect(kept()).toEqual([video, line('After')]);
});

it.each([
  { label: 'by default', options: undefined, focused: true },
  { label: 'while a dialog owns focus', options: { focus: false }, focused: false },
])('inserts and handles focus $label', async ({ options, focused }) => {
  const focus = vi.spyOn(editor.view, 'focus');
  putBlock(editor, video, options);
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  expect(kept()).toEqual([video]);
  expect(focus).toHaveBeenCalledTimes(focused ? 1 : 0);
});

it('adds after a picture that is chosen, and writes between the two', () => {
  putBlock(editor, picture('01'));
  putBlock(editor, picture('02'));
  editor.commands.setNodeSelection(0);
  putBlock(editor, video);
  type('Between');
  expect(kept()).toEqual([picture('01'), video, line('Between'), picture('02')]);
});

it('keeps words that are chosen', () => {
  editor.destroy();
  editor = open('<p>Read this</p><p>Then that</p>');
  editor.commands.setTextSelection({ from: 1, to: 10 });
  putBlock(editor, video);
  expect(kept()).toEqual([line('Read this'), video, line('Then that')]);
});

it('goes on in the words that are already below it', () => {
  editor.destroy();
  editor = open('<p>First</p><ul><li><p>Point</p></li></ul>');
  editor.commands.setTextSelection(6);
  putBlock(editor, video);
  type('New ');
  expect(JSON.stringify(kept())).toContain('New Point');
  expect(kept()).toHaveLength(3);
});

it('takes one step back for the block and its line', () => {
  type('First');
  putBlock(editor, video);
  editor.commands.undo();
  expect(JSON.stringify(kept())).not.toContain('video');
});
