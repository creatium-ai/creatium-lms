'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { hasPackage } from '@open-lms/contracts';
import { useRef, useState, type JSX, type ReactNode } from 'react';
import { namesHere, type AddName } from './add-choices';
import { cleanDoc } from './clean-doc';
import { ColorPanel } from './ColorPanel';
import { AddressPanel } from './AddressPanel';
import { AccessibilityCheck } from './AccessibilityCheck';
import { FindPanel } from './FindPanel';
import { putFold, putNote, putPart, putQuote } from './put';
import { chosenPart } from './inline-parts';
import { FootnotePanel } from './FootnotePanel';
import { MathPanel } from './MathPanel';
import { SymbolPanel } from './SymbolPanel';
import { TablePanel } from './TablePanel';
import { useAddMenu } from './useAddMenu';
import { useDeskKeys } from './useDeskKeys';
import type { Pictures } from './usePageEditor';
import * as S from './write-styles';

/** What a tool asks for under the toolbar. */
export type Panel =
  | 'link'
  | 'video'
  | 'embed'
  | 'button'
  | 'color'
  | 'highlight'
  | 'accessibility'
  | 'find'
  | 'symbol'
  | 'math'
  | 'table'
  | 'footnote';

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

/** Leave a selected equation or footnote so its edit panel does not hide the requested tool. */
export function usePanel(editor: Editor) {
  const [panel, showPanel] = useState<Panel | null>(null);
  const [times, setTimes] = useState(0);
  const setPanel = (next: Panel | null) => {
    if (
      (next === 'math' || next === 'footnote' || next === 'accessibility' || next === 'table') &&
      chosenPart(editor)
    ) {
      editor.commands.setTextSelection(editor.state.selection.to);
    }
    showPanel(next);
    setTimes((before) => before + 1);
  };
  return { panel, setPanel, times };
}

/** What the toolbar and the menu over the page can both ask for. */
export function useDesk({ editor, pictures, onPackage }: DeskOptions) {
  const { panel, setPanel, times } = usePanel(editor);
  const { picker, pick } = usePicturePicker({ editor, pictures });
  useDeskKeys(editor, setPanel);
  const put = (name: AddName): void => {
    switch (name) {
      case 'package':
        onPackage?.();
        break;
      case 'picture':
        pick();
        break;
      case 'note':
        putNote(editor);
        break;
      case 'fold':
        putFold(editor);
        break;
      case 'quote':
        putQuote(editor);
        break;
      case 'contents':
        putPart(editor, { type: 'contents' });
        break;
      case 'line':
        putPart(editor, { type: 'horizontalRule' });
        break;
      default:
        setPanel(name);
    }
  };
  const isPacked = useEditorState({ editor, selector: readPacked });
  const choices = namesHere(onPackage !== null && !isPacked);
  const menu = useAddMenu(editor, choices, put);
  const { isAdding } = pictures;
  return { editor, panel, setPanel, times, picker, menu, choices, put, isAdding };
}
type DeskState = ReturnType<typeof useDesk>;

interface AskedProps {
  editor: Editor;
  panel: Panel | null;
  /** How often a tool was asked for. */
  times: number;
  onClose: () => void;
}

function Asked({ panel, times, ...rest }: AskedProps): JSX.Element | null {
  switch (panel) {
    case null:
      return null;
    case 'color':
    case 'highlight':
      return <ColorPanel kind={panel} {...rest} />;
    case 'accessibility':
      return <AccessibilityCheck {...rest} />;
    case 'find':
      return <FindPanel {...rest} />;
    case 'symbol':
      return <SymbolPanel {...rest} />;
    case 'table':
      return <TablePanel {...rest} />;
    case 'footnote':
      return <FootnotePanel {...rest} />;
    case 'math':
      return <MathPanel {...rest} />;
    default:
      // Asked for again, it is about the words that are chosen now.
      return <AddressPanel key={`${panel} ${times}`} panel={panel} {...rest} />;
  }
}

interface DeskProps extends Pick<DeskState, 'editor' | 'panel' | 'setPanel' | 'times'> {
  picker?: ReactNode;
  children: ReactNode;
}

/** The toolbar, and what one of its tools asks for. */
export function Desk({
  editor,
  panel,
  setPanel,
  times,
  picker,
  children,
}: DeskProps): JSX.Element {
  const chosen = useEditorState({ editor, selector: () => chosenPart(editor) });
  return (
    <S.Desk>
      {children}
      <Asked
        // Another one that is chosen is asked about anew.
        key={chosen?.at}
        editor={editor}
        panel={chosen?.name ?? panel}
        times={times}
        onClose={() => setPanel(null)}
      />
      {picker}
    </S.Desk>
  );
}
