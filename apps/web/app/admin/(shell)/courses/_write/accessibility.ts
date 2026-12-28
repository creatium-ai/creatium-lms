import type { Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Selection } from '@tiptap/pm/state';
import { WRITE_COPY as C } from './write-copy';

export interface Issue {
  at: number;
  kind: 'image' | 'heading' | 'table';
  label: string;
}

/** The lesson title is level one. Only top-level blocks can be headings, pictures or tables. */
export function accessibilityIssues(doc: Node): Issue[] {
  const issues: Issue[] = [];
  let level = 1;
  let pictures = 0;
  let tables = 0;
  doc.forEach((node, at) => {
    switch (node.type.name) {
      case 'image':
        pictures++;
        if (node.attrs.decorative !== true && !String(node.attrs.alt ?? '').trim()) {
          issues.push({ at, kind: 'image', label: `Picture ${pictures} needs a description` });
        }
        break;
      case 'heading':
        if (node.attrs.level > level + 1) {
          issues.push({ at, kind: 'heading', label: 'Use Heading before Small heading' });
        }
        level = node.attrs.level;
        break;
      case 'table':
        tables++;
        if (
          !node.children.some((row) =>
            row.children.some((cell) => cell.type.name === 'tableHeader'),
          )
        ) {
          issues.push({ at, kind: 'table', label: `Table ${tables} needs headers` });
        }
        break;
    }
  });
  return issues;
}

/** Enter the first editable line, or select the picture to reveal its description field. */
export function visitIssue(editor: Editor, { at, kind }: Issue): void {
  if (kind === 'image') {
    editor.commands.setNodeSelection(at);
  } else {
    const { doc, tr } = editor.state;
    editor.view.dispatch(tr.setSelection(Selection.near(doc.resolve(at + 1))));
  }
  editor.view.focus();
  requestAnimationFrame(() => {
    if (editor.isDestroyed) {
      return;
    }
    const block = editor.view.nodeDOM(at);
    if (block instanceof HTMLElement) {
      const field = block.querySelector<HTMLInputElement>(`input[aria-label="${C.describe}"]`);
      field?.focus();
      (field ?? block.querySelector('td') ?? block).scrollIntoView?.({ block: 'center' });
    }
  });
}
