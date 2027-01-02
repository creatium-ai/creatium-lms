'use client';

import type { Editor } from '@tiptap/core';
import { useEffect, useLayoutEffect, useRef, useState, type JSX, type RefObject } from 'react';
import * as S from './add-menu-styles';
import { TableTools } from './TableTools';
import { ToolIcon } from './ToolIcon';
import type { AddMenuState } from './useAddMenu';
import { WRITE_COPY as C } from './write-copy';

interface Place {
  top: number;
  height: number;
}

/** Where a block of the page is in its sheet. It moves when a picture over it comes in. */
export function usePlace(
  editor: Editor,
  at: number,
  mark: RefObject<HTMLElement | null>,
  zoom: number,
): Place {
  const [place, setPlace] = useState<Place>({ top: 0, height: 0 });
  useLayoutEffect(() => {
    const measure = () => {
      const block = editor.isDestroyed ? null : editor.view.nodeDOM(at);
      const sheet = mark.current?.offsetParent;
      if (block instanceof HTMLElement && sheet instanceof HTMLElement) {
        const { top, height } = block.getBoundingClientRect();
        const bounds = sheet.getBoundingClientRect();
        // DOM rectangles are in viewport pixels, but the controls live in the zoomed sheet.
        const scale = sheet.offsetWidth && bounds.width ? bounds.width / sheet.offsetWidth : zoom;
        setPlace({ top: (top - bounds.top) / scale, height: height / scale });
      }
    };
    measure();
    // A short page keeps its height when a line becomes a table, or a table gets a row.
    editor.on('update', measure);
    const watcher = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    watcher?.observe(editor.view.dom);
    return () => {
      editor.off('update', measure);
      watcher?.disconnect();
    };
  }, [editor, at, mark, zoom]);
  return place;
}

/** While a slash has the menu open the focus is in the words, which name the choice for a reader. */
function useNamed(editor: Editor, { way, id, names, at }: AddMenuState): void {
  const name = way === 'slash' ? names[at] : undefined;
  useEffect(() => {
    const { dom } = editor.view;
    if (name !== undefined) {
      dom.setAttribute('aria-controls', id);
      dom.setAttribute('aria-activedescendant', `${id}-${name}`);
    }
    return () => {
      dom.removeAttribute('aria-controls');
      dom.removeAttribute('aria-activedescendant');
    };
  }, [editor, id, name]);
}

interface AddMenuProps {
  editor: Editor;
  menu: AddMenuState;
  zoom: number;
}

function Choices({ menu, top }: { menu: AddMenuState; top: number }): JSX.Element {
  const { id, names, at, way, choose, take, close } = menu;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const choice = list.current?.children[at];
    if (way === 'button' && choice instanceof HTMLElement) {
      choice.focus();
    }
    list.current?.scrollIntoView?.({ block: 'nearest' });
  }, [at, way, top]);
  return (
    <S.Menu
      ref={list}
      id={id}
      role="listbox"
      aria-label={C.plus}
      style={{ top }}
      onKeyDown={take}
      onBlur={(event) =>
        way === 'button' && !event.currentTarget.contains(event.relatedTarget) ? close() : undefined
      }
    >
      {names.map((name, place) => (
        <S.Choice
          key={name}
          id={`${id}-${name}`}
          type="button"
          role="option"
          tabIndex={-1}
          aria-selected={place === at}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => choose(name)}
        >
          <ToolIcon name={name} />
          {C[name]}
        </S.Choice>
      ))}
    </S.Menu>
  );
}

/** The button beside an empty line, and the menu under the line. */
export function AddMenu({ editor, menu, zoom }: AddMenuProps): JSX.Element {
  const mark = useRef<HTMLSpanElement>(null);
  const { top, height } = usePlace(editor, menu.line.at, mark, zoom);
  useNamed(editor, menu);
  return (
    <>
      <span ref={mark} />
      {menu.line.isOpen ? (
        // The same as the one in the toolbar, which is the one a keyboard and a reader get.
        <S.Plus
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          aria-expanded={menu.way !== null}
          style={{ top: top + height / 2 }}
          onMouseDown={(event) => event.preventDefault()}
          onClick={menu.toggle}
        >
          <ToolIcon name="plus" />
        </S.Plus>
      ) : null}
      {menu.line.isTable ? <TableTools editor={editor} top={top + height + 6} /> : null}
      {menu.way === null ? null : <Choices menu={menu} top={top + height + 8} />}
    </>
  );
}
