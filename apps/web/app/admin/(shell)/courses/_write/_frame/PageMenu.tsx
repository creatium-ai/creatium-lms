'use client';

import { styled } from '@mui/material/styles';
import { Menu, makerTokens as t, type MenuEntry } from '@open-lms/maker-ui';
import type { Editor } from '@tiptap/core';
import { GapCursor } from '@tiptap/pm/gapcursor';
import { NodeSelection, Selection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { useEffect, useLayoutEffect, useRef, useState, type JSX } from 'react';
import type { useDesk } from '../Desk';
import { tableActions } from '../TableTools';
import { glass } from '../write-styles';
import { WRITE_COPY as C } from '../write-copy';
import { canCut, copy, paste, protectPackage } from './clipboard';

type Desk = ReturnType<typeof useDesk>;
type Point = Pick<DOMRect, 'left' | 'top'>;

const Hint = styled('div')(({ theme }) => ({
  ...glass(theme),
  ...theme.typography.bodySm,
  position: 'fixed',
  bottom: t.space.md,
  left: '50%',
  transform: 'translateX(-50%)',
  padding: t.space.xs,
  zIndex: 2,
}));

const Anchor = styled('button')({
  position: 'fixed',
  pointerEvents: 'none',
  opacity: 0,
  width: 1,
  height: 1,
  border: 0,
  padding: 0,
});

function actions({ editor, setPanel }: Desk, warn: (hint: string) => void): MenuEntry[] {
  const empty = editor.state.selection.empty;
  const linkDisabled = editor.state.selection instanceof NodeSelection;
  const run = (action: () => Promise<void>, key: string) => () => {
    const modifier = navigator.platform.startsWith('Mac') ? 'Cmd' : 'Ctrl';
    void action().catch(() => warn(`Use ${modifier}+${key}.`));
  };
  const items: MenuEntry[] = [
    {
      id: 'cut',
      label: 'Cut',
      disabled: !canCut(editor),
      onSelect: run(() => copy(editor, true), 'X'),
    },
    { id: 'copy', label: 'Copy', disabled: empty, onSelect: run(() => copy(editor, false), 'C') },
    { id: 'paste', label: 'Paste', onSelect: run(() => paste(editor, false), 'V') },
    {
      id: 'plain',
      label: 'Paste without formatting',
      onSelect: run(() => paste(editor, true), 'Shift+V'),
    },
    { id: 'link', label: C.link, disabled: linkDisabled, onSelect: () => setPanel('link') },
  ];
  if (editor.isActive('table')) {
    items.push({ kind: 'divider', id: 'table' });
    for (const { name, disabled, onClick } of tableActions(editor)) {
      items.push({ id: name, label: C[name], disabled, onSelect: onClick });
    }
  }
  return items;
}

// Keep a selection under the pointer. Elsewhere, act on the clicked words or cell.
function pointAt(editor: Editor, point: Point, target: Element) {
  if (target.closest('.selectedCell')) {
    return;
  }
  const hit = editor.view.posAtCoords(point);
  const { selection, doc, tr } = editor.state;
  if (!hit || !editor.view.dom.contains(target)) {
    const { top, bottom } = editor.view.dom.getBoundingClientRect();
    const start = point.top < (top + bottom) / 2;
    const end = start ? Selection.atStart(doc) : Selection.atEnd(doc);
    const edge = start ? end.$from : end.$to;
    editor.view.dispatch(tr.setSelection(end.empty ? end : new GapCursor(edge)));
  } else if (hit.inside < 0 || hit.pos < selection.from || hit.pos > selection.to) {
    editor.view.dispatch(tr.setSelection(Selection.near(doc.resolve(hit.pos))));
  }
}

const nativeMenu = (event: MouseEvent) =>
  'pointerType' in event && Boolean(event.pointerType) && event.pointerType !== 'mouse';

function listen(editor: Editor, show: (point: Point) => void) {
  const { dom } = editor.view;
  const sheet = dom.closest<HTMLElement>('[data-lesson-sheet]') ?? dom;
  const context = (event: MouseEvent) => {
    if (
      nativeMenu(event) ||
      event.shiftKey ||
      !editor.isEditable ||
      !(event.target instanceof Element) ||
      event.target.closest('input, textarea, button, [data-edit-controls], [data-page-draft]')
    ) {
      return;
    }
    event.preventDefault();
    const point = { left: event.clientX, top: event.clientY };
    if (point.left || point.top || !dom.contains(event.target)) {
      pointAt(editor, point, event.target);
    }
    show(point);
  };
  const key = (event: KeyboardEvent) => {
    if (event.target !== dom || !editor.isEditable) {
      return;
    }
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      const { left, bottom } = editor.view.coordsAtPos(editor.state.selection.head);
      show({ left, top: bottom });
    }
  };
  const release = protectPackage(editor);
  sheet.addEventListener('contextmenu', context);
  dom.addEventListener('keydown', key);
  return () => {
    release();
    sheet.removeEventListener('contextmenu', context);
    dom.removeEventListener('keydown', key);
  };
}

interface MenuProps {
  editor: Editor;
  items: MenuEntry[];
  point: Point;
  close: () => void;
}

// The menu owns focus, arrow navigation and Escape. Its trigger sits at the pointer.
function AtPoint({ editor, items, point, close }: MenuProps): JSX.Element {
  const anchor = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    anchor.current?.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')?.click();
  }, [point]);
  return (
    <div ref={anchor}>
      <Menu
        label="Page actions"
        placement="bottom-start"
        items={items}
        onOpenChange={(open) => {
          if (!open) {
            close();
          }
        }}
        renderTrigger={(trigger) => (
          <Anchor
            {...trigger}
            type="button"
            aria-label="Page actions"
            tabIndex={-1}
            style={point}
            onFocus={() => editor.view.focus()}
          />
        )}
      />
    </div>
  );
}

export function PageMenu({ desk }: { desk: Desk }): JSX.Element | null {
  const { editor } = desk;
  const editable = useEditorState({ editor, selector: () => editor.isEditable });
  const [point, show] = useState<Point | null>(null);
  const [hint, warn] = useState('');
  useEffect(() => {
    if (!editable) {
      show(null);
      return;
    }
    return listen(editor, (where) => {
      warn('');
      show(where);
    });
  }, [editor, editable]);
  useEffect(() => {
    if (hint) {
      const timer = window.setTimeout(() => warn(''), 5000);
      return () => window.clearTimeout(timer);
    }
  }, [hint]);
  if (point && editable) {
    return (
      <AtPoint editor={editor} point={point} items={actions(desk, warn)} close={() => show(null)} />
    );
  }
  return hint ? <Hint role="alert">{hint}</Hint> : null;
}
