'use client';

import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { useEffect, useRef } from 'react';

type Asked = 'find' | 'link';

/** On a Mac, Ctrl+K takes away the rest of the line, so only Cmd+K is the one for a link there. */
const isLinkKey = (event: KeyboardEvent): boolean =>
  event.key.toLowerCase() === 'k' &&
  !event.shiftKey &&
  !event.altKey &&
  (navigator.platform.startsWith('Mac') ? event.metaKey : event.ctrlKey);

const isFindKey = (event: KeyboardEvent): boolean =>
  (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'h';

/** Only words can have a link: not a picture that is chosen, nor what is typed under it. */
const canLink = ({ state }: Editor, { target }: KeyboardEvent): boolean =>
  !(state.selection instanceof NodeSelection) &&
  !(target instanceof Element && target.closest('input, textarea, select, button'));

/** False when the panel to find words is not open yet. */
function backToFind(dom: HTMLElement): boolean {
  const input = dom
    .closest('[role="dialog"]')
    ?.querySelector<HTMLInputElement>('[data-find-input]');
  input?.focus();
  input?.select();
  return Boolean(input);
}

/** Ctrl+H and Ctrl+K, as in other editors. Ctrl+F stays the browser's own. */
export function useDeskKeys(editor: Editor, open: (panel: Asked) => void): void {
  const latest = useRef(open);
  useEffect(() => {
    latest.current = open;
  });
  useEffect(() => {
    const { dom } = editor.view;
    const press = (event: KeyboardEvent) => {
      if (isLinkKey(event)) {
        // Also where there can be no link, as the browser would leave the page for its own search.
        event.preventDefault();
        if (canLink(editor, event)) {
          latest.current('link');
        }
      } else if (isFindKey(event)) {
        event.preventDefault();
        if (!backToFind(dom)) {
          latest.current('find');
        }
      }
    };
    dom.addEventListener('keydown', press);
    return () => dom.removeEventListener('keydown', press);
  }, [editor]);
}
