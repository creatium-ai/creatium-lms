import type { PageBlock } from '@open-lms/contracts';
import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanDoc } from '../clean-doc';
import { EXTENSIONS } from '../extensions';
import { putFold, putNote, putPart, putQuote, putTable } from '../put';

const PICTURE: PageBlock = {
  type: 'image',
  attrs: { pictureId: '9b2e6a55-4d0e-9d55-8d0d-5f8f6a010001', alt: '' },
};
const VIDEO: PageBlock = { type: 'video', attrs: { url: 'https://youtu.be/abc123DEF45' } };
const BUTTON: PageBlock = {
  type: 'button',
  attrs: { label: 'Practice', url: 'https://example.org/practice' },
};
const line = (text: string): PageBlock => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});

let editor: Editor;
const open = (...content: PageBlock[]) => {
  editor = new Editor({ extensions: EXTENSIONS, content: { type: 'doc', content } });
};
const kept = () => cleanDoc(editor.getJSON()).content;
const types = () => kept().map(({ type }) => type);
/** Words where the cursor is, as an author writes them. */
const write = (text: string) => editor.view.dispatch(editor.state.tr.insertText(text));
afterEach(() => editor.destroy());

/** Everything the menu puts on a page. */
const PUTS: [string, PageBlock['type'], () => void][] = [
  ['a picture', 'image', () => putPart(editor, PICTURE)],
  ['a video', 'video', () => putPart(editor, VIDEO)],
  ['a divider', 'horizontalRule', () => putPart(editor, { type: 'horizontalRule' })],
  ['a button', 'button', () => putPart(editor, BUTTON)],
  ['a note', 'note', () => putNote(editor)],
  ['a table', 'table', () => putTable(editor, { columns: 3, rows: 3 })],
  ['a fold-out', 'details', () => putFold(editor)],
  ['a quote', 'blockquote', () => putQuote(editor)],
];
const isPart = (type: string) => ['image', 'video', 'button', 'horizontalRule'].includes(type);

describe.each(PUTS)('%s', (_, type, put) => {
  it('stays when another is added right after it', () => {
    open({ type: 'paragraph' });
    editor.commands.focus('end');
    put();
    put();
    expect(types().filter((each) => each === type)).toHaveLength(2);
  });

  it('stays, with its words, when another is added while the cursor is in it', () => {
    open({ type: 'paragraph' });
    editor.commands.focus('end');
    put();
    write('First');
    put();
    write('Second');
    expect(types().filter((each) => each === type)).toHaveLength(2);
    expect(JSON.stringify(kept())).toMatch(/First.*Second/);
  });

  it('goes after a picture that is chosen, and not in its place', () => {
    open(PICTURE, line('Below'));
    editor.commands.setNodeSelection(0);
    put();
    expect(types().slice(0, 2)).toEqual(['image', type]);
    expect(JSON.stringify(kept())).toContain('Below');
  });

  it('keeps the words that are chosen', () => {
    open(line('Read this'), line('Then that'));
    editor.commands.setTextSelection({ from: 1, to: 10 });
    put();
    expect(JSON.stringify(kept())).toMatch(/Read this.*Then that/);
    expect(types()).toContain(type);
  });

  it.each(PUTS)('and then %s: both stay', (_name, next, putNext) => {
    open({ type: 'paragraph' });
    editor.commands.focus('end');
    put();
    putNext();
    expect(types().filter((each) => each !== 'paragraph')).toEqual([type, next]);
    // What is one thing never holds the cursor: what is typed next stands under it.
    if (isPart(next)) {
      write('After');
      expect(kept().at(-1)).toEqual(line('After'));
    }
  });
});
