import type { Editor } from '@tiptap/core';

// Use the rendered widths so resized and automatic columns share the printable width.
function sizeColumns(table: HTMLTableElement, copy: HTMLTableElement) {
  const widths = Array.from(
    table.querySelectorAll('col'),
    (col) => col.getBoundingClientRect().width || parseFloat(col.style.width || col.style.minWidth),
  );
  const total = widths.reduce((sum, width) => sum + width, 0);
  if (total > 0) {
    copy.querySelectorAll('col').forEach((col, index) => {
      col.style.width = String((100 * widths[index]!) / total) + '%';
    });
  }
}

// Tiptap owns the tbody. Its table view ignores siblings of the live table.
function printTable(table: HTMLTableElement) {
  const copy = table.cloneNode(true) as HTMLTableElement;
  copy.hidden = true;
  copy.setAttribute('data-print-table', '');
  copy.contentEditable = 'false';
  sizeColumns(table, copy);
  const first = copy.rows[0];
  // A rowspan cannot cross from the header group into the body.
  if (
    first &&
    Array.from(first.cells).every((cell) => cell.tagName === 'TH' && cell.rowSpan === 1)
  ) {
    copy.createTHead().append(first);
  }
  table.after(copy);
  return copy;
}

function footnotes(editor: Editor) {
  const list = document.createElement('ol');
  list.hidden = true;
  list.setAttribute('data-print-notes', '');
  // Use the same document order as the inline numbers, including closed sections.
  editor.state.doc.descendants((node) => {
    if (node.type.name === 'footnote') {
      const item = document.createElement('li');
      item.textContent = String(node.attrs.text);
      list.append(item);
    }
  });
  if (list.childElementCount) {
    editor.view.dom.closest('[data-lesson-sheet]')?.append(list);
  }
  return list;
}

export function printLayout(editor: Editor) {
  const tables = editor.view.dom.querySelectorAll<HTMLTableElement>('.tableWrapper > table');
  const copies = Array.from(tables, printTable);
  const notes = footnotes(editor);
  return () => {
    copies.forEach((table) => table.remove());
    notes.remove();
  };
}
