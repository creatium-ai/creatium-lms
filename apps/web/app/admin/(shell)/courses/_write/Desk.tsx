'use client';

import type { Editor } from '@tiptap/core';
import { useRef, useState, type JSX } from 'react';
import type { AddName } from './add-choices';
import { ColorPanel } from './ColorPanel';
import { AddressPanel } from './AddressPanel';
import { putFold, putNote, putPart, putQuote, putTable } from './put';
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
  if (panel === null) {
    return null;
  }
  return panel === 'color' || panel === 'highlight' ? (
    <ColorPanel kind={panel} {...rest} />
  ) : (
    <AddressPanel key={panel} panel={panel} {...rest} />
  );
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
