'use client';

import { styled } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { makerTokens as t } from '@open-lms/maker-ui';
import type { Editor } from '@tiptap/core';
import { AllSelection, TextSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { useEffect, useLayoutEffect, useRef, useState, type JSX } from 'react';
import type { Panel, useDesk } from '../Desk';
import { Toolbar } from '../tool-styles';
import { glass } from '../write-styles';
import { Marks, Panels } from './TextTools';

type Props = { desk: ReturnType<typeof useDesk> };

const Card = styled(Toolbar)(({ theme }) => ({
  ...glass(theme),
  position: 'fixed',
  zIndex: 1,
  paddingInline: t.space.xxs,
  gap: t.space.xxs,
  width: 'max-content',
}));

function selected(editor: Editor) {
  const { selection, doc } = editor.state;
  if (
    !editor.isEditable ||
    selection.empty ||
    !(selection instanceof TextSelection || selection instanceof AllSelection)
  ) {
    return null;
  }
  const { from, to } = selection;
  return doc.textBetween(from, to) && editor.can().setMark('bold') ? `${from}-${to}` : null;
}

// Measure the whole range, including intervening lines, in viewport pixels at any sheet zoom.
function bounds(editor: Editor) {
  const { from, to } = editor.state.selection;
  const start = editor.view.domAtPos(from);
  const end = editor.view.domAtPos(to);
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);
  return range.getBoundingClientRect();
}

const gap = t.space.xs;
function inView(rect: DOMRect, edge: number) {
  return (
    rect.bottom > edge &&
    rect.top < window.innerHeight &&
    rect.right > 0 &&
    rect.left < window.innerWidth
  );
}

function place(editor: Editor, card: HTMLElement) {
  const rect = bounds(editor);
  const { width, height } = card.getBoundingClientRect();
  const header = card.parentElement?.querySelector('header');
  const edge = header?.getBoundingClientRect().bottom ?? 0;
  const above = rect.top - gap - height;
  const top = above >= edge + gap ? above : rect.bottom + gap;
  const center = (rect.left + rect.right - width) / 2;
  const left = Math.max(gap, Math.min(center, window.innerWidth - width - gap));
  const fits = left + width + gap <= window.innerWidth && top + height + gap <= window.innerHeight;
  card.style.visibility = fits && inView(rect, edge) ? 'visible' : 'hidden';
  card.style.left = `${left}px`;
  card.style.top = `${top}px`;
}

function keys(editor: Editor, card: HTMLElement, dismiss: () => void) {
  return (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      if (card.contains(document.activeElement)) {
        editor.view.focus();
      }
      dismiss();
    } else if (event.altKey && event.key === 'F10' && card.style.visibility === 'visible') {
      event.preventDefault();
      card.querySelector('button')?.focus({ preventScroll: true });
    }
  };
}

function watch(editor: Editor, card: HTMLElement, dismiss: () => void) {
  const controller = new AbortController();
  const options = { signal: controller.signal, capture: true };
  const { dom } = editor.view;
  const measure = () => place(editor, card);
  const outside = (event: Event) => {
    const target = event.target;
    if (target instanceof Node && !dom.contains(target) && !card.contains(target)) {
      dismiss();
    }
  };
  document.addEventListener('focusin', outside, options);
  document.addEventListener('pointerdown', outside, options);
  document.addEventListener('keydown', keys(editor, card, dismiss), options);
  window.addEventListener('scroll', measure, options);
  window.addEventListener('resize', measure, options);
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
  observer?.observe(dom);
  observer?.observe(card);
  const header = card.parentElement?.querySelector('header');
  if (header) {
    observer?.observe(header);
  }
  editor.on('update', measure);
  return () => {
    controller.abort();
    observer?.disconnect();
    editor.off('update', measure);
  };
}

function useSelectionCard({ editor, setPanel }: Props['desk']) {
  const card = useRef<HTMLDivElement>(null);
  const palette = useRef<'color' | 'highlight' | null>(null);
  const [closed, close] = useState(false);
  useLayoutEffect(() => {
    if (card.current) {
      place(editor, card.current);
    } else if (palette.current) {
      editor.view.dom
        .closest('[role="dialog"]')
        ?.querySelector<HTMLButtonElement>(`header button[data-kind="${palette.current}"]`)
        ?.focus();
      palette.current = null;
    }
  });
  useEffect(() => {
    if (card.current) {
      return watch(editor, card.current, () => close(true));
    }
  }, [editor, closed]);
  const onPanel = (name: Panel) => {
    // A keyboard press removes the focused button. A click leaves focus in the page.
    if (
      card.current?.contains(document.activeElement) &&
      (name === 'color' || name === 'highlight')
    ) {
      palette.current = name;
    }
    close(true);
    setPanel(name);
  };
  return { card, closed, onPanel };
}

function SelectionCard({ desk }: Props): JSX.Element | null {
  const { card, closed, onPanel } = useSelectionCard(desk);
  return closed ? null : (
    <Card
      ref={card}
      role="toolbar"
      aria-label="Selection tools"
      aria-keyshortcuts="Alt+F10"
      onMouseDown={(event) => event.preventDefault()}
    >
      <Marks editor={desk.editor} />
      <Panels desk={desk} names={['color', 'highlight', 'link']} onPanel={onPanel} />
    </Card>
  );
}

export function SelectionTools({ desk }: Props): JSX.Element | null {
  const fine = useMediaQuery('(pointer: fine)');
  const [touch, setTouch] = useState(false);
  const { editor } = desk;
  const key = useEditorState({ editor, selector: () => selected(editor) });
  useEffect(() => {
    const { dom } = editor.view;
    const pointer = (event: PointerEvent) => setTouch(event.pointerType === 'touch');
    dom.addEventListener('pointerdown', pointer);
    return () => dom.removeEventListener('pointerdown', pointer);
  }, [editor]);
  return fine && !touch && key ? <SelectionCard key={key} desk={desk} /> : null;
}
