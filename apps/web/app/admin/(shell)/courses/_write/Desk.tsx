'use client';

import type { Editor } from '@tiptap/core';
import { useEffect, useRef, useState, type JSX } from 'react';
import type { AddName } from './add-choices';
import { ColorPanel } from './ColorPanel';
import { AddressPanel } from './AddressPanel';
import { FindPanel } from './FindPanel';
import { putFold, putNote, putPart, putQuote, putTable } from './put';
import { SymbolPanel } from './SymbolPanel';
import { Toolbar, type Panel } from './Toolbar';
import { useAddMenu } from './useAddMenu';
import type { Pictures } from './usePageEditor';
import * as S from './write-styles';

interface DeskOptions {
  editor: Editor;
  pictures: Pictures;
}

function usePicturePicker({ editor, pictures }: DeskOptions) {
  const input = useRef<HTMLInputElement>(null);
  const picker = (
    <input
      ref={input}
      type="file"
      accept="image/*"
      multiple
      hidden
      onChange={(event) => {
        void pictures.add(editor, [...(event.target.files ?? [])]);
        event.target.value = '';
      }}
    />
  );
  return { picker, pick: () => input.current?.click() };
}

/** What the toolbar and the menu over the page can both ask for. */
export function useDesk({ editor, pictures }: DeskOptions) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const { picker, pick } = usePicturePicker({ editor, pictures });
  useFindKey(editor, () => setPanel('find'));
  const put = (name: AddName): void => {
    switch (name) {
      case 'picture':
        pick();
        break;
      case 'video':
      case 'embed':
      case 'button':
        setPanel(name);
        break;
      case 'note':
        putNote(editor);
        break;
      case 'table':
        putTable(editor);
        break;
      case 'fold':
        putFold(editor);
        break;
      case 'quote':
        putQuote(editor);
        break;
      case 'line':
        putPart(editor, { type: 'horizontalRule' });
        break;
    }
  };
  const menu = useAddMenu(editor, put);
  return { editor, panel, setPanel, picker, menu, isAdding: pictures.isAdding };
}
type DeskState = ReturnType<typeof useDesk>;

interface AskedProps {
  editor: Editor;
  panel: Panel | null;
  onClose: () => void;
}

function Asked({ panel, ...rest }: AskedProps): JSX.Element | null {
  switch (panel) {
    case null:
      return null;
    case 'color':
    case 'highlight':
      return <ColorPanel kind={panel} {...rest} />;
    case 'find':
      return <FindPanel {...rest} />;
    case 'symbol':
      return <SymbolPanel {...rest} />;
    default:
      return <AddressPanel key={panel} panel={panel} {...rest} />;
  }
}

/** Ctrl+H, as in other editors. Ctrl+F stays the browser's own. */
function useFindKey(editor: Editor, open: () => void): void {
  const latest = useRef(open);
  useEffect(() => {
    latest.current = open;
  });
  useEffect(() => {
    const { dom } = editor.view;
    const press = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'h') {
        event.preventDefault();
        const input = dom
          .closest('[role="dialog"]')
          ?.querySelector<HTMLInputElement>('[data-find-input]');
        if (input) {
          input.focus();
          input.select();
        } else {
          latest.current();
        }
      }
    };
    dom.addEventListener('keydown', press);
    return () => dom.removeEventListener('keydown', press);
  }, [editor]);
}

/** The toolbar, and what one of its tools asks for. */
export function Desk({ editor, panel, setPanel, picker, menu, isAdding }: DeskState): JSX.Element {
  return (
    <S.Desk>
      <Toolbar
        editor={editor}
        panel={panel}
        onPanel={(next) => setPanel(panel === next ? null : next)}
        menu={menu}
        isAdding={isAdding}
      />
      <Asked editor={editor} panel={panel} onClose={() => setPanel(null)} />
      {picker}
    </S.Desk>
  );
}
