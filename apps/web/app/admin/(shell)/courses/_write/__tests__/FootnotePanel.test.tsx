import { Editor } from '@tiptap/core';
import { act, cleanup, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { useDesk } from '../Desk';
import { usePictures } from '../usePictures';
import { EXTENSIONS } from '../extensions';
import { FootnotePanel } from '../FootnotePanel';
import { WRITE_COPY as C } from '../write-copy';

let editor: Editor;
afterEach(() => {
  cleanup();
  editor.view.dom.remove();
  editor.destroy();
});

it('keeps focus in the page when navigation selects a footnote', () => {
  editor = new Editor({ extensions: EXTENSIONS, content: '<p>a<sup data-note="note"></sup>b</p>' });
  document.body.append(editor.view.dom);
  editor.commands.setNodeSelection(2);
  editor.view.dom.focus();
  renderInTheme(<FootnotePanel editor={editor} onClose={vi.fn()} />);
  expect(screen.getByDisplayValue('note')).toBeTruthy();
  expect(document.activeElement).toBe(editor.view.dom);
});

it('adds a footnote after a selected picture without replacing it', async () => {
  const picture = {
    type: 'image',
    attrs: { pictureId: '9b2e6a55-4d0e-9d55-8d0d-5f8f6a010001', alt: '' },
  };
  const below = { type: 'paragraph', content: [{ type: 'text', text: 'Below' }] };
  editor = new Editor({
    extensions: EXTENSIONS,
    content: { type: 'doc', content: [picture, below] },
  });
  editor.commands.setNodeSelection(0);
  renderInTheme(<FootnotePanel editor={editor} onClose={vi.fn()} />);
  const input = screen.getByRole('textbox', { name: C.footnoteText });
  expect(document.activeElement).toBe(input);
  await userEvent.type(input, 'Source');
  await userEvent.click(screen.getByRole('button', { name: C.add }));
  expect(editor.getJSON().content).toMatchObject([
    picture,
    { type: 'paragraph', content: [{ type: 'footnote', attrs: { text: 'Source' } }] },
    below,
  ]);
});

it.each(['words', 'whole page'] as const)(
  'keeps selected %s when adding a footnote',
  async (scope) => {
    editor = new Editor({ extensions: EXTENSIONS, content: '<p>one two three</p><p>next</p>' });
    if (scope === 'words') {
      editor.commands.setTextSelection({ from: 1, to: 8 });
    } else {
      editor.commands.selectAll();
    }
    renderInTheme(<FootnotePanel editor={editor} onClose={vi.fn()} />);
    await userEvent.type(screen.getByRole('textbox', { name: C.footnoteText }), 'Source');
    await userEvent.click(screen.getByRole('button', { name: C.add }));
    const note = { type: 'footnote', attrs: { text: 'Source' } };
    expect(editor.getJSON().content).toMatchObject([
      {
        type: 'paragraph',
        content:
          scope === 'words'
            ? [{ text: 'one two' }, note, { text: ' three' }]
            : [{ text: 'one two three' }],
      },
      {
        type: 'paragraph',
        content: scope === 'words' ? [{ text: 'next' }] : [{ text: 'next' }, note],
      },
    ]);
  },
);

it.each([
  ['math', 'footnote', '<span data-tex="x"></span>'],
  ['footnote', 'math', '<sup data-note="note"></sup>'],
  ['math', 'table', '<span data-tex="x"></span>'],
  ['footnote', 'table', '<sup data-note="note"></sup>'],
] as const)('opens Add next to the selected %s', (before, next, inline) => {
  editor = new Editor({ extensions: EXTENSIONS, content: '<p>a' + inline + 'b</p>' });
  editor.commands.setNodeSelection(2);
  const { result } = renderHook(() =>
    useDesk({ editor, pictures: usePictures(), onPackage: null }),
  );
  act(() => result.current.menu.choose(next));
  expect(result.current.panel).toBe(next);
  expect(editor.state.selection.empty).toBe(true);
  expect(editor.state.selection.from).toBe(3);
  expect(editor.state.doc.nodeAt(2)?.type.name).toBe(before);
});
