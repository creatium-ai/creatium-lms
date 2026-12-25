import { PageDocInput, type PageBlock } from '@open-lms/contracts';
import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanDoc } from '../clean-doc';
import { EXTENSIONS } from '../extensions';
import { putNote } from '../put';

const PICTURE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const line = (text: string): PageBlock & { type: 'paragraph' } => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});
const list = {
  type: 'bulletList',
  content: [{ type: 'listItem', content: [line('One')] }],
} as const satisfies PageBlock;

let editor: Editor;
const open = (...content: object[]) => {
  editor = new Editor({ extensions: EXTENSIONS, content: { type: 'doc', content } });
  return editor;
};
const kept = () => {
  const doc = cleanDoc(editor.getJSON());
  expect(PageDocInput.parse(doc)).toEqual(doc);
  return doc.content;
};
afterEach(() => editor.destroy());

/** One of each part a page can have. */
const PARTS: PageBlock[] = [
  { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'One' }] },
  line('words'),
  list,
  { type: 'blockquote', content: [line('said')] },
  { type: 'horizontalRule' },
  { type: 'image', attrs: { pictureId: PICTURE, alt: 'A desk' } },
  { type: 'image', attrs: { pictureId: PICTURE, alt: '', size: 'small', caption: 'By hand' } },
  { type: 'video', attrs: { url: 'https://videos.example.org/1' } },
  { type: 'button', attrs: { label: 'Practice', url: 'https://example.org/practice' } },
  { type: 'note', content: [line('Listen'), list] },
];

describe('what the editor holds', () => {
  it('is what was opened, for every part of a page', () => {
    open(...PARTS);
    expect(kept()).toEqual(PARTS);
  });

  it('stays the same when it is copied and pasted', () => {
    const html = open(...PARTS).getHTML();
    editor.destroy();
    editor = new Editor({ extensions: EXTENSIONS, content: html });
    expect(kept()).toEqual(PARTS);
  });

  it('leaves out a button that leads nowhere', () => {
    open({ type: 'button', attrs: { label: 'Go', url: 'javascript:alert(1)' } }, line('words'));
    expect(kept()).toEqual([line('words')]);
  });
});

describe('a note', () => {
  it('goes around the line with the cursor, and off again with Backspace', () => {
    open(line('Listen')).commands.focus('end');
    putNote(editor);
    expect(kept()).toEqual([{ type: 'note', content: [line('Listen')] }]);
    editor.commands.focus('start');
    editor.commands.keyboardShortcut('Backspace');
    expect(kept()).toEqual([line('Listen')]);
  });

  it('is an empty one beside what cannot be in it', () => {
    open({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'One' }] });
    editor.commands.focus('end');
    putNote(editor);
    expect(kept().map(({ type }) => type)).toEqual(['heading', 'note']);
  });
});
