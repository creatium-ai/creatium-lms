import { LINE_SIDES, LINE_SPACINGS, MAX_INDENT, type LineLook } from '@open-lms/contracts';
import { Extension, type Editor } from '@tiptap/core';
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

const inList = (editor: Editor): 'taskItem' | 'listItem' | null =>
  (['taskItem', 'listItem'] as const).find((name) => editor.isActive(name)) ?? null;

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
  const indent = (lookHere(editor).indent ?? 0) + step;
  if (indent >= 0 && indent <= MAX_INDENT) {
    placeLines(editor, { indent: indent || null });
  }
  return true;
}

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
  addKeyboardShortcuts() {
    return {
      'Mod-]': () => indentLines(this.editor, 1),
      'Mod-[': () => indentLines(this.editor, -1),
    };
  },
});
