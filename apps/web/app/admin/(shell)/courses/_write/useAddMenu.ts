'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { useId, useState, type KeyboardEvent } from 'react';
import { choicesFor, stepTo, type AddName } from './add-choices';
import { lineHere } from './line-here';

/** Opened by its button, it has the focus. Opened by a slash, the words keep it. */
type Way = 'button' | 'slash';

const read = ({ editor }: { editor: Editor }) => lineHere(editor.state);

/** What is open, and of what. */
function useOpen(editor: Editor, all: readonly AddName[]) {
  const line = useEditorState({ editor, selector: read });
  const [isPressed, setPressed] = useState(false);
  /** The line whose slash is only a slash: the menu was closed on it. */
  const [closedAt, setClosedAt] = useState<number | null>(null);
  const isSlash = line.typed !== null && closedAt !== line.at;
  if (line.typed === null && closedAt !== null) {
    setClosedAt(null);
  }
  const names = isSlash && !isPressed ? choicesFor(line.typed ?? '', all) : all;
  const slash = isSlash && names.length > 0 ? 'slash' : null;
  const way: Way | null = isPressed ? 'button' : slash;
  const close = () => {
    setPressed(false);
    setClosedAt(line.typed === null ? null : line.at);
  };
  return { line, names, way, setPressed, close };
}

/** A key alone, that is not part of a letter still being made, and that the menu had a use for. */
function takeKey(event: KeyboardEvent, onKey: (key: string) => boolean): void {
  const hasModifier = event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
  if (!event.nativeEvent.isComposing && !hasModifier && onKey(event.key)) {
    event.preventDefault();
    event.stopPropagation();
  }
}

/** The menu that puts something on the page, by its button or by a slash on an empty line. */
export function useAddMenu(editor: Editor, all: readonly AddName[], put: (name: AddName) => void) {
  const id = useId();
  const { line, names, way, setPressed, close } = useOpen(editor, all);
  const [chosen, setChosen] = useState<AddName | null>(null);
  const at = Math.max(0, chosen === null ? 0 : names.indexOf(chosen));
  const choose = (name: AddName) => {
    close();
    setChosen(null);
    if (line.typed !== null) {
      const from = line.at + 1;
      editor.commands.deleteRange({ from, to: from + line.typed.length + 1 });
    }
    put(name);
  };
  /** Whether the key was one for the menu. */
  const onKey = (key: string): boolean => {
    const next = stepTo(key, at, names.length);
    if (next !== null) {
      setChosen(names[next] ?? null);
    } else if (key === 'Enter') {
      choose(names[at] ?? 'picture');
    } else if (key === 'Escape') {
      close();
      editor.commands.focus();
    }
    return next !== null || key === 'Enter' || key === 'Escape';
  };
  const take = (event: KeyboardEvent) => takeKey(event, onKey);
  const toggle = () => {
    setChosen(null);
    if (way === null) {
      setPressed(true);
    } else {
      close();
    }
  };
  const onTyping = (event: KeyboardEvent) => (way === 'slash' ? take(event) : undefined);
  return { id, line, names, way, at, choose, take, onTyping, toggle, close };
}

export type AddMenuState = ReturnType<typeof useAddMenu>;
