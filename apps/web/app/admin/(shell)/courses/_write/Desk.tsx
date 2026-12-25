'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { hasPackage } from '@open-lms/contracts';
import { useRef, useState, type JSX } from 'react';
import { namesHere, type AddName } from './add-choices';
import { cleanDoc } from './clean-doc';
import { AddressPanel } from './AddressPanel';
import { putFold, putNote, putPart, putQuote, putTable } from './put';
import { Toolbar, type Panel } from './Toolbar';
import { useAddMenu } from './useAddMenu';
import type { Pictures } from './usePageEditor';
import * as S from './write-styles';

interface DeskOptions {
  editor: Editor;
  pictures: Pictures;
  /** Asks for a package. Null where the page can have none. */
  onPackage: (() => void) | null;
}

function usePicturePicker({ editor, pictures }: Omit<DeskOptions, 'onPackage'>) {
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

const readPacked = ({ editor }: { editor: Editor }): boolean =>
  hasPackage(cleanDoc(editor.getJSON()));

/** What the toolbar and the menu over the page can both ask for. */
export function useDesk({ editor, pictures, onPackage }: DeskOptions) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const { picker, pick } = usePicturePicker({ editor, pictures });
  const puts: Record<AddName, () => void> = {
    picture: pick,
    video: () => setPanel('video'),
    embed: () => setPanel('embed'),
    button: () => setPanel('button'),
    package: () => onPackage?.(),
    note: () => putNote(editor),
    table: () => putTable(editor),
    fold: () => putFold(editor),
    quote: () => putQuote(editor),
    line: () => putPart(editor, { type: 'horizontalRule' }),
  };
  const put = (name: AddName): void => puts[name]();
  const isPacked = useEditorState({ editor, selector: readPacked });
  const menu = useAddMenu(editor, namesHere(onPackage !== null && !isPacked), put);
  return { editor, panel, setPanel, picker, menu, isAdding: pictures.isAdding };
}
type DeskState = ReturnType<typeof useDesk>;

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
      {panel === null ? null : (
        <AddressPanel key={panel} editor={editor} panel={panel} onClose={() => setPanel(null)} />
      )}
      {picker}
    </S.Desk>
  );
}
