import { Extension, type Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Slice, type ResolvedPos } from '@tiptap/pm/model';
import { Plugin, type EditorState } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { codeIn, losesPictures, preparePaste, showsNothing } from './paste';
import { isHtmlSource } from './paste-source';

/** What there is to say about a paste. */
export interface PasteTold {
  /** The code that became a page, until something else is changed. Null: nothing to take back. */
  source: (text: string | null) => void;
  pictures: (areLeftOut: boolean) => void;
  tables: (areConverted: boolean) => void;
}

/** Where a text is being put just as it is. */
const asText = new WeakSet<EditorView>();

export function pasteAsText(view: EditorView, text: string, event?: ClipboardEvent): void {
  asText.add(view);
  try {
    view.pasteText(text, event);
  } finally {
    asText.delete(view);
  }
}

/** Takes the page away again, and puts the code there as the letters it is. */
export function keepAsText(editor: Editor, text: string): void {
  editor.commands.undo();
  pasteAsText(editor.view, text);
  editor.commands.focus();
}

const isCodeAt = (place: ResolvedPos): boolean =>
  place.parent.type.spec.code === true || place.marks().some(({ type }) => type.name === 'code');
const isInCode = ({ selection, storedMarks }: EditorState): boolean =>
  isCodeAt(selection.$from) || storedMarks?.some(({ type }) => type.name === 'code') === true;

/** What is known of a paste between its steps. */
interface Paste {
  /** The plain text beside what has a look. */
  plain: string;
  /** Code that is a page, found in this paste. */
  source: string | null;
  isReading: boolean;
}

const nothing = (): Paste => ({ plain: '', source: null, isReading: false });

/** Code that shows nothing stays as its letters: it would only be gone. */
const isPage = (text: string): boolean => isHtmlSource(text) && !showsNothing(text);

/** An editor for code gives its colors along: then the page is in the words, not in the look. */
function sourceIn(html: string, plain: string): string | null {
  const words = codeIn(html);
  if (!words?.trimStart().startsWith('<') || !isPage(words)) {
    return null;
  }
  return isPage(plain) ? plain : words;
}

/**
 * The first line goes into the line with the cursor, which keeps its own place. An empty one has
 * nothing to keep: what is pasted takes its place, and stays in the middle if it was there.
 */
function placedFirst(slice: Slice, { state }: EditorView): Slice {
  const first = slice.content.firstChild;
  const { $from, empty } = state.selection;
  const isOnEmptyLine =
    empty && $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0;
  const isPlaced = first?.type.name === 'paragraph' && Object.values(first.attrs).some(Boolean);
  return isOnEmptyLine && isPlaced
    ? new Slice(slice.content, 0, slice.content.childCount === 1 ? 0 : slice.openEnd)
    : slice;
}

type Now = { paste: Paste };

const reading =
  (now: Now, told: PasteTold) =>
  (html: string, view: EditorView): string => {
    const { paste } = now;
    if (!paste.isReading) {
      paste.source = isInCode(view.state) ? null : sourceIn(html, paste.plain);
    }
    const shown = paste.isReading ? html : (paste.source ?? html);
    const { html: page, converted } = preparePaste(shown);
    told.tables(converted);
    told.pictures(losesPictures(shown));
    return page;
  };

const taking =
  (now: Now) =>
  (view: EditorView, event: ClipboardEvent): boolean => {
    const { source, isReading } = now.paste;
    if (source === null) {
      return false;
    }
    // A step of its own, so that taking it back takes nothing else along.
    view.dispatch(closeHistory(view.state.tr));
    if (isReading || event.clipboardData?.getData('text/html')) {
      return false;
    }
    now.paste.isReading = true;
    const isDone = view.pasteHTML(source, event);
    now.paste = nothing();
    return isDone;
  };

const pastePlugin = (now: Now, told: PasteTold) =>
  new Plugin({
    props: {
      handleDOMEvents: {
        paste: (_view, event) => {
          now.paste = { ...nothing(), plain: event.clipboardData?.getData('text/plain') ?? '' };
          told.pictures(false);
          return false;
        },
      },
      // Called for plain text only. Nothing is given back, so that the editor reads it as always.
      clipboardTextParser: (text, place, isPlain, view) => {
        const stays = isPlain || asText.has(view) || isCodeAt(place) || isInCode(view.state);
        now.paste = { ...nothing(), source: !stays && isPage(text) ? text : null };
        return null as never;
      },
      transformPastedHTML: reading(now, told),
      transformPasted: placedFirst,
      handlePaste: taking(now),
    },
  });

/** Reads what is pasted: code of a page as that page, and the look of other programs as ours. */
export function pasteHtml(told: PasteTold) {
  const now = { paste: nothing() };
  return Extension.create({
    name: 'pasteHtml',
    addProseMirrorPlugins: () => [pastePlugin(now, told)],
    onTransaction: ({ transaction }) => {
      if (transaction.docChanged) {
        told.source(transaction.getMeta('paste') ? now.paste.source : null);
        now.paste = nothing();
      }
    },
  });
}
