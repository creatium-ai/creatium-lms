import { Editor } from '@tiptap/core';
import { expect, it, vi } from 'vitest';
import { cleanDoc } from '../clean-doc';
import { EXTENSIONS } from '../extensions';
import { preparePaste } from '../paste';
import { tableLimit } from '../table-limit';

it('refuses a paste wider than the space left, then accepts a smaller one', () => {
  const warn = vi.fn();
  const table = (n: number) => '<table><tr>' + '<td>Next</td>'.repeat(n) + '</tr></table>';
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: [...EXTENSIONS, tableLimit(warn)],
    content: table(3),
    editorProps: { transformPastedHTML: (html) => preparePaste(html).html },
  });
  try {
    editor.commands.setTextSelection(4);
    editor.commands.goToNextCell();
    editor.commands.goToNextCell();
    const before = cleanDoc(editor.getJSON());
    editor.view.pasteHTML(table(12), new Event('paste') as ClipboardEvent);
    expect(warn).toHaveBeenCalled();
    expect(cleanDoc(editor.getJSON())).toEqual(before);
    editor.view.pasteHTML(table(10), new Event('paste') as ClipboardEvent);
    const block = cleanDoc(editor.getJSON()).content[0];
    expect(block?.type === 'table' && block.content[0]?.content).toHaveLength(12);
  } finally {
    editor.destroy();
  }
});
