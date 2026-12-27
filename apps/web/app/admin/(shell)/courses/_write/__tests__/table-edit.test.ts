import { PageDocInput } from '@open-lms/contracts';
import { Editor } from '@tiptap/core';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { cleanDoc } from '../clean-doc';
import { EXTENSIONS } from '../extensions';
import { canRemove, canSort, sortRows, widenColumn } from '../table-edit';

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

it('keeps the selected column when the first row changes size', () => {
  editor.commands.setContent(
    '<table><tr><td>Long name</td><td>1</td></tr><tr><td>Z</td><td>2</td></tr></table>',
  );
  into('2');
  sortRows(editor, -1);
  expect(words()).toEqual(['Z 2', 'Long name 1']);
  expect(editor.state.selection.$from.parent.textContent).toBe('2');
  sortRows(editor, 1);
  expect(words()).toEqual(['Long name 1', 'Z 2']);
});

it('compares signed decimals and thousands by value', () => {
  const values = ['3.25', '-5', '3.5', '1,200', '2', '-10', '3.125', '900'];
  editor.commands.setContent(
    '<table>' + values.map((v) => '<tr><td>' + v + '</td></tr>').join('') + '</table>',
  );
  into('3.25');
  sortRows(editor, 1);
  expect(words()).toEqual(['-10', '-5', '2', '3.125', '3.25', '3.5', '900', '1,200']);
});

it.each([
  ['-0,125', '0,125 %', '0,250', '3,125 %', '4 %', '5 %'],
  ['€3', '€4,50', '€5', '€12', '€100', '€1.200,50'],
  ['−$5', '3,5 %', '4 %', '12 %', '100 %', '€1,200'],
  ['−3,5 €', '4,50 €', '20 €', '1.200,40 €', '1.200,50 €', '1,201 €'],
  ['-$5', '$3.25', '$3.5', '$20', '$900', '$1,200'],
  ['-10%', '-5%', '3.25%', '3.5%', '100%', '1,200%'],
  ['₹-2', '₹.5', '₹ 3', '₹12', '₹700', '₹1,400'],
  // A cell with a decimal comma, or with two dots, says that a dot groups in the whole column.
  ['95,5 €', '1.000 €', '1.200,50 €'],
  ['€12', '€950', '€1.000', '€1.000.000'],
  ['95.5', '1,000', '1,200.50'],
  // Nothing here says so: a dot is the decimal sign, as before.
  ['1.5', '2.25', '10'],
  ['1.000', '2', '900'],
])('orders amounts starting at %s in both directions', (...values) => {
  editor.commands.setContent(
    '<table>' +
      [...values]
        .reverse()
        .map((v) => '<tr><td>' + v + '</td></tr>')
        .join('') +
      '</table>',
  );
  into(values[0] ?? '');
  sortRows(editor, 1);
  expect(words()).toEqual(values);
  sortRows(editor, -1);
  expect(words()).toEqual([...values].reverse());
});

it('keeps later edits savable after an oversized column is pasted or dragged', () => {
  editor.commands.setContent('<table><tr><td colwidth="1500">First</td></tr></table>');
  expect(kept()[0]?.content[0]?.attrs?.colwidth).toEqual([1200]);
  into('First');
  editor.commands.setCellAttribute('colwidth', [1800]);
  editor.commands.insertContent('New ');
  expect(kept()[0]?.content[0]?.attrs?.colwidth).toEqual([1200]);
  expect(words()).toEqual(['New First']);
});

it('disables row removal in a cell that spans every row', () => {
  editor.commands.setContent(
    '<table><tr><td rowspan="2">Both</td><td>A</td></tr><tr><td>B</td></tr></table>',
  );
  into('Both');
  expect(canRemove(editor)).toEqual({ row: false, column: true });
  into('B');
  expect(canRemove(editor).row).toBe(true);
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
