import { PageDocInput, type PageBlock } from '@open-lms/contracts';
import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanDoc } from '../clean-doc';
import { EXTENSIONS } from '../extensions';
import { putFold, putNote, putTable } from '../put';

const PICTURE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const line = (text: string): PageBlock & { type: 'paragraph' } => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});
const list = {
  type: 'bulletList',
  content: [{ type: 'listItem', content: [line('One')] }],
} as const satisfies PageBlock;

const cell = (type: 'tableHeader' | 'tableCell', words?: string) => ({
  type,
  content: [words ? line(words) : { type: 'paragraph' as const }],
});
const fold = (title: string, ...content: (typeof list | ReturnType<typeof line>)[]) =>
  ({
    type: 'details',
    content: [
      { type: 'detailsSummary', content: [{ type: 'text', text: title }] },
      { type: 'detailsContent', content },
    ],
  }) satisfies PageBlock;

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
  { type: 'embed', attrs: { url: 'https://example.org/chart', title: 'Calls', height: 'tall' } },
  { type: 'embed', attrs: { url: 'https://example.org/map', title: 'Map' } },
  { type: 'button', attrs: { label: 'Practice', url: 'https://example.org/practice' } },
  { type: 'note', content: [line('Listen'), list] },
  {
    type: 'table',
    content: [
      { type: 'tableRow', content: [cell('tableHeader', 'When'), cell('tableHeader', 'What')] },
      { type: 'tableRow', content: [cell('tableCell', 'Before'), cell('tableCell')] },
    ],
  },
  fold('If they wait', line('Wait too'), list),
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

describe('a table and a fold-out', () => {
  it('start on an empty line', () => {
    open({ type: 'paragraph' }).commands.focus('end');
    putTable(editor);
    const [table] = kept();
    expect(table?.type === 'table' && table.content.map(({ content }) => content.length)).toEqual([
      3, 3, 3,
    ]);
  });

  it('a fold-out takes the line with it, and Backspace gives it back', () => {
    open(line('Wait too')).commands.focus('end');
    putFold(editor);
    editor.commands.insertContent('Title');
    expect(kept()).toEqual([fold('Title', line('Wait too'))]);
    editor.commands.focus('start');
    editor.commands.keyboardShortcut('Backspace');
    expect(kept()).toEqual([line('Title'), line('Wait too')]);
  });

  it('go after a box that cannot hold them', () => {
    open({ type: 'note', content: [line('Listen')] }).commands.focus('end');
    putTable(editor);
    expect(kept().map(({ type }) => type)).toEqual(['note', 'table']);
    putFold(editor);
    expect(kept().map(({ type }) => type)).toEqual(['note', 'table', 'details']);
  });

  it('a row that lost a cell gets an empty one', () => {
    const rows = [[cell('tableCell', 'a'), cell('tableCell', 'b')], [cell('tableCell', 'c')]];
    const content = rows.map((cells) => ({ type: 'tableRow', content: cells }));
    const doc = cleanDoc({ type: 'doc', content: [{ type: 'table', content }] } as never);
    expect(PageDocInput.safeParse(doc).success).toBe(true);
    expect(JSON.stringify(doc)).toContain('"c"');
  });
});
