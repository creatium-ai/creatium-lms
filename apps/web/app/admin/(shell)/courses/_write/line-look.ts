import { LINE_SIDES, LINE_SPACINGS, MAX_INDENT, type LineLook } from '@open-lms/contracts';
import { Extension, type Editor } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { placed } from '../../../../_page/line-look';

const LINES = ['paragraph', 'heading'] as const;

/** What a line says of its place, as far as a page knows it. */
export function lookOf(attrs: Record<string, unknown> = {}): LineLook {
  const align = LINE_SIDES.find((one) => one === attrs.align);
  const spacing = LINE_SPACINGS.find((one) => one === attrs.spacing);
  const indent = Math.min(Math.trunc(Number(attrs.indent) || 0), MAX_INDENT);
  return { ...(align && { align }), ...(indent > 0 && { indent }), ...(spacing && { spacing }) };
}

/** Another program says it with a style. */
function sideOf({ dataset, style }: HTMLElement): string | null {
  const side = dataset['align'] ?? style.textAlign;
  return side === 'right' ? 'end' : side || null;
}

const said = (name: keyof LineLook, parseHTML: (element: HTMLElement) => string | null) => ({
  [name]: {
    default: null,
    parseHTML: (element: HTMLElement) => lookOf({ [name]: parseHTML(element) })[name] ?? null,
    renderHTML: (attrs: Record<string, unknown>) => placed(lookOf({ [name]: attrs[name] })),
  },
});

const isItem = (name: string) => name === 'listItem' || name === 'taskItem';

function inList(editor: Editor) {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const { name } = $from.node(depth).type;
    if (isItem(name)) {
      return name;
    }
  }
  return null;
}

/** Never fall back to moving an outer item when the inner one cannot move. */
export function itemKeys(this: { editor: Editor; name: string }) {
  const { editor, name } = this;
  const here = () => inList(editor) === name;
  return {
    Enter: () => here() && editor.commands.splitListItem(name),
    Tab: () => here() && editor.commands.sinkListItem(name),
    'Shift-Tab': () => here() && editor.commands.liftListItem(name),
  };
}

/** A list supplies its own indent, including on paste and keyboard conversion. */
const listIndents = () =>
  new Plugin({
    appendTransaction(changes, _before, after) {
      if (!changes.some((change) => change.docChanged)) {
        return null;
      }
      const tr = after.tr;
      after.doc.descendants((node, pos, parent) => {
        if (parent && isItem(parent.type.name) && node.attrs.indent) {
          tr.setNodeAttribute(pos, 'indent', null);
        }
        return !node.isTextblock;
      });
      return tr.docChanged ? tr : null;
    },
  });

/** Every chosen line, a heading too. */
export function placeLines(editor: Editor, look: Record<keyof LineLook, unknown> | object): void {
  const go = editor.chain().focus();
  LINES.reduce((chain, name) => chain.updateAttributes(name, look), go).run();
}

export const lookHere = (editor: Editor): LineLook =>
  lookOf(editor.getAttributes(editor.isActive('heading') ? 'heading' : 'paragraph'));

/** One step in or out. In a list, that is what a deeper list is for. */
export function indentLines(editor: Editor, step: 1 | -1): boolean {
  const item = inList(editor);
  if (item) {
    const go = editor.chain().focus();
    return (step > 0 ? go.sinkListItem(item) : go.liftListItem(item)).run();
  }
  return editor
    .chain()
    .focus()
    .command(({ tr }) => {
      const { from, to } = tr.selection;
      tr.doc.nodesBetween(from, to, (node, pos, parent) => {
        if (node.type.name !== 'heading' && node.type.name !== 'paragraph') {
          return;
        }
        if (parent && isItem(parent.type.name)) {
          return;
        }
        const indent = (lookOf(node.attrs).indent ?? 0) + step;
        if (indent >= 0 && indent <= MAX_INDENT) {
          tr.setNodeAttribute(pos, 'indent', indent || null);
        }
      });
      return true;
    })
    .run();
}

/** As in Google Docs. The left side is where a line stands anyway. */
const SIDE_KEYS = { l: null, e: 'center', r: 'end', j: 'justify' } as const;

const sideKeys = (editor: Editor) =>
  Object.fromEntries(
    Object.entries(SIDE_KEYS).map(([key, align]) => [
      `Mod-Shift-${key}`,
      () => {
        placeLines(editor, { align });
        return true;
      },
    ]),
  );

export const LineLooks = Extension.create({
  name: 'lineLooks',
  addGlobalAttributes: () => [
    {
      types: [...LINES],
      attributes: {
        ...said('align', sideOf),
        ...said('indent', ({ dataset }) => dataset['indent'] ?? null),
        ...said('spacing', ({ dataset }) => dataset['spacing'] ?? null),
      },
    },
  ],
  addProseMirrorPlugins: () => [listIndents()],
  addKeyboardShortcuts() {
    return {
      'Mod-]': () => indentLines(this.editor, 1),
      'Mod-[': () => indentLines(this.editor, -1),
      ...sideKeys(this.editor),
    };
  },
});
