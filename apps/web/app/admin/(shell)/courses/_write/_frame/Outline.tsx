'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { Button } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { keepBelowBar } from '../below-bar';
import * as S from './outline-styles';

type Entry = { title: string; at: number; small: boolean };

/** Only top-level headings belong to the lesson outline. Positions follow live edits. */
function sections({ editor }: { editor: Editor }): Entry[] {
  const rows: Entry[] = [];
  editor.state.doc.forEach((node, offset) => {
    if (node.type.name === 'heading' && node.textContent.trim()) {
      rows.push({ title: node.textContent.trim(), at: offset + 1, small: node.attrs.level === 3 });
    }
  });
  return rows;
}

function jump(editor: Editor, at: number): void {
  editor.chain().focus().setTextSelection(at).scrollIntoView().run();
  const heading = editor.view.nodeDOM(at - 1);
  if (heading instanceof HTMLElement) {
    heading.scrollIntoView?.({ block: 'center' });
  }
}

interface Props {
  editor: Editor;
  onClose: () => void;
  reveal: boolean;
}

export function Outline({ editor, onClose, reveal }: Props): JSX.Element {
  const headings = useEditorState({ editor, selector: sections });
  const outline = useRef<HTMLElement>(null);
  useEffect(() => keepBelowBar(outline.current), []);
  useEffect(() => {
    const nav = outline.current;
    if (reveal && nav) {
      nav.focus({ preventScroll: true });
      // The outline starts directly below the sticky header, whose height varies.
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      nav
        .closest('[role="dialog"]')
        ?.scrollTo?.({ top: 0, behavior: reduced ? 'instant' : 'smooth' });
    }
  }, [reveal]);
  return (
    <S.Outline ref={outline} tabIndex={-1} aria-label="Lesson outline">
      <div>
        Outline
        <Button variant="tertiary" size="sm" aria-label="Hide outline" onClick={onClose}>
          Hide
        </Button>
      </div>
      {!headings.length && <p>Add headings to see them here.</p>}
      {headings.map(({ title, at, small }) => (
        <button type="button" key={at} data-small={small} onClick={() => jump(editor, at)}>
          {title}
        </button>
      ))}
    </S.Outline>
  );
}
