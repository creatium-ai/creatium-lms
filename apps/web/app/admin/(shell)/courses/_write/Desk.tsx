'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { hasPackage } from '@open-lms/contracts';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';
import { namesHere, type AddName } from './add-choices';
import { cleanDoc } from './clean-doc';
import { ColorPanel } from './ColorPanel';
import { AddressPanel } from './AddressPanel';
import { AccessibilityCheck } from './AccessibilityCheck';
import { FindPanel } from './FindPanel';
import { putFold, putNote, putPart, putQuote, putTable } from './put';
import { chosenPart } from './inline-parts';
import { FootnotePanel } from './FootnotePanel';
import { MathPanel } from './MathPanel';
import { SymbolPanel } from './SymbolPanel';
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

/** Leave a selected equation or footnote so its edit panel does not hide the requested tool. */
function usePanel(editor: Editor) {
  const [panel, showPanel] = useState<Panel | null>(null);
  const setPanel = (next: Panel | null) => {
    if (
      (next === 'math' || next === 'footnote' || next === 'accessibility') &&
      chosenPart(editor)
    ) {
      editor.commands.setTextSelection(editor.state.selection.to);
    }
    showPanel(next);
  };
  return { panel, setPanel };
}

/** What the toolbar and the menu over the page can both ask for. */
export function useDesk({ editor, pictures, onPackage }: DeskOptions) {
  const { panel, setPanel } = usePanel(editor);
  const { picker, pick } = usePicturePicker({ editor, pictures });
  useFindKey(editor, () => setPanel('find'));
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
      case 'table':
        putTable(editor);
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
  return { editor, panel, setPanel, picker, menu, choices, put, isAdding: pictures.isAdding };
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
    case 'accessibility':
      return <AccessibilityCheck {...rest} />;
    case 'find':
      return <FindPanel {...rest} />;
    case 'symbol':
      return <SymbolPanel {...rest} />;
    case 'footnote':
      return <FootnotePanel {...rest} />;
    case 'math':
      return <MathPanel {...rest} />;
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
export function Desk({
  editor,
  panel,
  setPanel,
  picker,
  menu,
  isAdding,
  children,
}: DeskState & { children?: ReactNode }): JSX.Element {
  const chosen = useEditorState({ editor, selector: () => chosenPart(editor) });
  return (
    <S.Desk>
      {children ?? (
        <Toolbar
          editor={editor}
          panel={panel}
          onPanel={(next) => setPanel(panel === next ? null : next)}
          menu={menu}
          isAdding={isAdding}
        />
      )}
      <Asked
        // Another one that is chosen is asked about anew.
        key={chosen?.at}
        editor={editor}
        panel={chosen?.name ?? panel}
        onClose={() => setPanel(null)}
      />
      {picker}
    </S.Desk>
  );
}
