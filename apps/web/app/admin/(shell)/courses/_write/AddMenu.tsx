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
function usePlace(editor: Editor, at: number, mark: RefObject<HTMLElement | null>): Place {
  const [place, setPlace] = useState<Place>({ top: 0, height: 0 });
  useLayoutEffect(() => {
    const measure = () => {
      const block = editor.isDestroyed ? null : editor.view.nodeDOM(at);
      const sheet = mark.current?.offsetParent;
      if (block instanceof HTMLElement && sheet) {
        const { top, height } = block.getBoundingClientRect();
        setPlace({ top: top - sheet.getBoundingClientRect().top, height });
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const watcher = new ResizeObserver(measure);
    watcher.observe(editor.view.dom);
    return () => watcher.disconnect();
  }, [editor, at, mark]);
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
export function AddMenu({ editor, menu }: AddMenuProps): JSX.Element {
  const mark = useRef<HTMLSpanElement>(null);
  const { top, height } = usePlace(editor, menu.line.at, mark);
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
