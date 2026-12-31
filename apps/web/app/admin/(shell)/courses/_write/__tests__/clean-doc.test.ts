import { PageDocInput, type PageBlock } from '@open-lms/contracts';
import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanDoc } from '../clean-doc';
import { EXTENSIONS } from '../extensions';
import { indentLines, placeLines } from '../line-look';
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
  { type: 'image', attrs: { pictureId: PICTURE, alt: '', decorative: true } },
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
    putTable(editor, { columns: 3, rows: 3 });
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
    putTable(editor, { columns: 3, rows: 3 });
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

describe('how words look', () => {
  const words = (html: string) => {
    editor = new Editor({ extensions: EXTENSIONS, content: html });
    const [first] = kept();
    return first?.type === 'paragraph' ? first.content : undefined;
  };

  it('keeps every mark a page knows', () => {
    const marks = [
      { type: 'color', attrs: { color: '#AA3300' } },
      { type: 'highlight', attrs: { color: 'accent' } },
      { type: 'size', attrs: { size: 'huge' } },
      { type: 'font', attrs: { name: 'serif' } },
      { type: 'strike' },
      { type: 'superscript' },
    ];
    open({ type: 'paragraph', content: [{ type: 'text', text: 'All', marks }] });
    const [first] = kept();
    const again = words(editor.getHTML());
    expect(first).toMatchObject({ content: again });
    const types = again?.[0]?.type === 'text' ? again[0].marks?.map(({ type }) => type) : [];
    expect(new Set(types)).toEqual(new Set(marks.map(({ type }) => type)));
  });

  it('drops unrecognised font names and pasted font styles', () => {
    expect(
      words('<p><span data-word-font="unknown" style="font-family:Comic">Plain</span></p>'),
    ).toEqual([{ type: 'text', text: 'Plain' }]);
  });

  it('leaves out a color it does not know, and one of another program', () => {
    const color = { type: 'color', attrs: { color: 'red;position:fixed' } };
    open({ type: 'paragraph', content: [{ type: 'text', text: 'Odd', marks: [color] }] });
    expect(kept()).toEqual([line('Odd')]);
    editor.destroy();
    expect(words('<p><span style="color:#ff0000;font-size:30px">Red</span></p>')).toEqual([
      { type: 'text', text: 'Red' },
    ]);
  });
});

it('keeps the side of a picture that has room beside it', () => {
  const picture = (attrs: object) => ({ type: 'image', attrs: { pictureId: PICTURE, ...attrs } });
  open(picture({ size: 'small', side: 'end' }), picture({ size: 'full', side: 'start' }));
  const pictures = [
    { type: 'image', attrs: { pictureId: PICTURE, alt: '', size: 'small', side: 'end' } },
    { type: 'image', attrs: { pictureId: PICTURE, alt: '' } },
  ];
  expect(kept()).toEqual(pictures);
  editor.commands.setContent(editor.getHTML());
  expect(kept()).toEqual(pictures);
});

it('keeps equations and footnotes among the words, and beside raised ones', () => {
  const content = [
    { type: 'text', text: 'm' },
    { type: 'text', text: '2', marks: [{ type: 'superscript' }] },
    { type: 'footnote', attrs: { text: 'Square meters' } },
    { type: 'math', attrs: { tex: 'a^2' } },
  ];
  open({ type: 'paragraph', content });
  expect(kept()).toEqual([{ type: 'paragraph', content }]);
  editor.commands.setContent(editor.getHTML());
  expect(kept()).toEqual([{ type: 'paragraph', content }]);
});

describe('how lines stand', () => {
  it('is kept, and left out where a line says nothing', () => {
    open(line('One'));
    placeLines(editor, { align: 'center', spacing: 'wide' });
    indentLines(editor, 1);
    const attrs = { align: 'center', indent: 1, spacing: 'wide' };
    expect(kept()).toEqual([{ ...line('One'), attrs }]);
    const html = editor.getHTML();
    editor.commands.setContent(html);
    expect(kept()).toEqual([{ ...line('One'), attrs }]);
    placeLines(editor, { align: null, spacing: null });
    indentLines(editor, -1);
    indentLines(editor, -1);
    expect(kept()).toEqual([line('One')]);
  });

  it('is read from another program only where a page knows it', () => {
    editor = new Editor({
      extensions: EXTENSIONS,
      content: '<p style="text-align:right;line-height:9">A</p><p style="text-align:left">B</p>',
    });
    expect(kept()).toEqual([{ ...line('A'), attrs: { align: 'end' } }, line('B')]);
  });

  it('keeps a check list, with one in it', () => {
    const item = (checked: boolean, ...content: object[]) => ({
      type: 'taskItem',
      attrs: { checked },
      content,
    });
    const inner = { type: 'taskList', content: [item(true, line('Done'))] };
    const checks = { type: 'taskList', content: [item(false, line('To do'), inner)] };
    open(checks);
    expect(kept()).toEqual([checks]);
  });
});
