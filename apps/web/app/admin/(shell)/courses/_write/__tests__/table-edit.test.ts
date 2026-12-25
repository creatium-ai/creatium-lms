import { PageDocInput } from '@open-lms/contracts';
import { Editor } from '@tiptap/core';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { cleanDoc } from '../clean-doc';
import { EXTENSIONS } from '../extensions';
import { canSort, sortRows, widenColumn } from '../table-edit';

let editor: Editor;
const HTML = `<table><tr><th>Name</th><th>Calls</th></tr><tr><td>Cy</td><td>10</td></tr>
<tr><td>Al</td><td>9</td></tr><tr><td>Bo</td><td></td></tr></table>`;

beforeEach(() => {
  editor = new Editor({ extensions: EXTENSIONS, content: HTML });
});
afterEach(() => editor.destroy());

const kept = () => {
  const doc = cleanDoc(editor.getJSON());
  expect(PageDocInput.parse(doc)).toEqual(doc);
  const [table] = doc.content;
  return table?.type === 'table' ? table.content : [];
};
const words = () => {
  const rows = [...editor.state.doc.child(0).children];
  return rows.map((row) => row.children.map((cell) => cell.textContent).join(' '));
};
/** Puts the cursor in the cell that says this. */
function into(text: string): void {
  editor.state.doc.descendants((node, at) => {
    if (node.isText && node.text === text) {
      editor.commands.setTextSelection(at);
    }
  });
}

it('sorts by the column with the cursor, with numbers as numbers and the empty ones last', () => {
  into('10');
  sortRows(editor, 1);
  expect(words()).toEqual(['Name Calls', 'Al 9', 'Cy 10', 'Bo ']);
  into('10');
  sortRows(editor, -1);
  expect(words()).toEqual(['Name Calls', 'Cy 10', 'Al 9', 'Bo ']);
  into('Al');
  sortRows(editor, 1);
  expect(words()).toEqual(['Name Calls', 'Al 9', 'Bo ', 'Cy 10']);
});

it('gives a column a width in every row, and never less than one can use', () => {
  into('10');
  widenColumn(editor, 1);
  expect(kept().map((row) => row.content.map(({ attrs }) => attrs))).toEqual(
    Array.from({ length: 4 }, () => [undefined, { colwidth: [192] }]),
  );
  Array.from({ length: 9 }, () => widenColumn(editor, -1));
  expect(kept()[0]?.content[1]?.attrs).toEqual({ colwidth: [64] });
});

it('merges cells and gives them a color, and then sorts no more', () => {
  into('Cy');
  const from = editor.state.selection.$from.before(3);
  into('10');
  const to = editor.state.selection.$from.before(3);
  editor.commands.setCellSelection({ anchorCell: from, headCell: to });
  editor.commands.mergeOrSplit();
  editor.commands.setCellAttribute('color', 'accent');
  expect(kept()[1]?.content).toMatchObject([{ attrs: { colspan: 2, color: 'accent' } }]);
  expect(canSort(editor)).toBe(false);
  const before = kept();
  editor.commands.setContent(editor.getHTML());
  expect(kept()).toEqual(before);
});
