import { Extension, type Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export interface Asked {
  text: string;
  isExact: boolean;
}
interface Found {
  from: number;
  to: number;
}
interface FindState {
  asked: Asked;
  found: Found[];
  /** Which of them is looked at. */
  at: number;
  replaced?: number;
}

const NOTHING: FindState = { asked: { text: '', isExact: false }, found: [], at: 0 };
const KEY = new PluginKey<FindState>('find');
/** Stands for what is no text, such as a line break, so places in the text stay places in the page. */
const NO_TEXT = '\uFFFC';

function allOf(doc: Node, { text, isExact }: Asked): Found[] {
  if (text === '') {
    return [];
  }
  const wanted = new RegExp(
    text.replaceAll('\u00a0', ' ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    isExact ? 'gu' : 'giu',
  );
  const found: Found[] = [];
  doc.descendants((node, at) => {
    if (node.isTextblock) {
      const words = node.textBetween(0, node.content.size, NO_TEXT, NO_TEXT);
      for (const { index, 0: hit } of words.replaceAll('\u00a0', ' ').matchAll(wanted)) {
        const from = at + 1 + index;
        found.push({ from, to: from + hit.length });
      }
    }
  });
  return found;
}

/** The first one from the cursor on. */
const nearest = (found: Found[], { selection }: EditorState): number =>
  Math.max(
    0,
    found.findIndex(({ from }) => from >= selection.from),
  );

export const foundIn = ({ state }: Editor): FindState => KEY.getState(state) ?? NOTHING;

export const FindWords = Extension.create({
  name: 'findWords',
  addProseMirrorPlugins: () => [
    new Plugin<FindState>({
      key: KEY,
      state: {
        init: () => NOTHING,
        apply(tr, now, _before, state) {
          const next = tr.getMeta(KEY) as Partial<FindState> | undefined;
          if (!next && !tr.docChanged) {
            return now;
          }
          const asked = next?.asked ?? now.asked;
          const found = allOf(tr.doc, asked);
          const at = next?.at ?? (next?.asked ? nearest(found, state) : now.at);
          return {
            asked,
            found,
            at: Math.min(at, Math.max(0, found.length - 1)),
            replaced: next?.replaced,
          };
        },
      },
      props: {
        decorations(state) {
          const { found, at } = KEY.getState(state) ?? NOTHING;
          const marks = found.map(({ from, to }, place) =>
            Decoration.inline(from, to, { class: place === at ? 'is-found is-now' : 'is-found' }),
          );
          return DecorationSet.create(state.doc, marks);
        },
      },
    }),
  ],
});

/** Brings the one that is looked at onto the screen. The focus stays where it is typed. */
function showNow(editor: Editor): void {
  const match = editor.view.dom.querySelector<HTMLElement>('.is-now');
  if (!match) {
    return;
  }
  const screen = match.closest<HTMLElement>('[role="dialog"]');
  const bar = screen?.querySelector(':scope > header');
  match.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: 'instant' });
  if (screen && bar) {
    const top = bar.getBoundingClientRect().bottom;
    const bottom = Math.min(
      screen.getBoundingClientRect().bottom,
      window.visualViewport?.height ?? window.innerHeight,
    );
    const rect = match.getBoundingClientRect();
    screen.scrollTop += rect.top + rect.height / 2 - (top + bottom) / 2;
  }
}

export function find(editor: Editor, asked: Asked): void {
  editor.view.dispatch(editor.state.tr.setMeta(KEY, { asked }));
  showNow(editor);
}

export function findNext(editor: Editor, way: 1 | -1): void {
  const { found, at } = foundIn(editor);
  if (found.length > 0) {
    const next = (at + way + found.length) % found.length;
    editor.view.dispatch(editor.state.tr.setMeta(KEY, { at: next }));
    showNow(editor);
  }
}

/** From the last to the first, so that no place moves before its turn. */
function put(editor: Editor, places: Found[], text: string, all = false): void {
  const { tr, schema } = editor.state;
  for (const { from, to } of places.toReversed()) {
    const marks = tr.doc.resolve(from + 1).marks();
    tr.replaceWith(from, to, text === '' ? [] : schema.text(text, marks));
  }
  editor.view.dispatch(tr.setMeta(KEY, { at: 0, replaced: all ? places.length : undefined }));
}

/** Changes the one that is looked at, and goes on to the one after it. */
export function replaceNow(editor: Editor, text: string): void {
  const { found, at, asked } = foundIn(editor);
  const now = found[at];
  if (now) {
    put(editor, [now], text);
    const after = editor.state.doc.resolve(now.from + text.length);
    const { tr } = editor.state;
    editor.view.dispatch(tr.setSelection(TextSelection.near(after)).setMeta(KEY, { asked }));
    showNow(editor);
  }
}

/** How many there were. */
export function replaceAll(editor: Editor, text: string): number {
  const { found } = foundIn(editor);
  if (found.length > 0) {
    put(editor, found, text, true);
  }
  return found.length;
}
