'use client';

import type { PageDoc } from '@open-lms/contracts';
import type { Editor } from '@tiptap/core';
import { EditorContent, useEditorState } from '@tiptap/react';
import { useId, useRef, useState, type JSX } from 'react';
import { usePlace } from '../AddMenu';
import { Desk, usePanel } from '../Desk';
import { lineHere } from '../line-here';
import { PastedNote } from '../PastedNote';
import { TableTools } from '../TableTools';
import { useDeskKeys } from '../useDeskKeys';
import { usePasted } from '../usePasted';
import { useWordsEditor } from '../useWordsEditor';
import { placeholder, WORD_PARTS } from '../word-extensions';
import { Words } from '../words-styles';
import { WRITE_COPY as C } from '../write-copy';
import * as S from './styles';
import { WordsToolbar } from './WordsToolbar';

export interface WordsEditorProps {
  label: string;
  placeholder: string;
  hint: string;
  error?: string;
  /** What it opens with. It keeps what is written by itself from then on. */
  start: PageDoc;
  onChange: (doc: PageDoc) => void;
}

/** What is said under the words: what a paste left behind. */
function useNotes() {
  const [isLeftOut, leaveOut] = useState(false);
  const [tableProblem, setTableProblem] = useState<string | null>(null);
  const said = [isLeftOut ? C.noPictures : null, tableProblem].filter(Boolean).join(' ');
  return { said, leaveOut, setTableProblem };
}

function useWords({ start, onChange, error, ...words }: WordsEditorProps, id: string) {
  const [parts] = useState(() => [...WORD_PARTS, placeholder(() => words.placeholder)]);
  const notes = useNotes();
  const pasted = usePasted(notes);
  const editor = useWordsEditor({
    ...{ parts, start, notes, pasted },
    write: onChange,
    attributes: {
      'aria-label': words.label,
      'aria-describedby': error ? `${id}-error ${id}-hint` : `${id}-hint`,
      ...(error ? { 'aria-invalid': 'true' } : {}),
    },
    onPictures: () => notes.leaveOut(true),
  });
  return { editor, pasted, said: notes.said };
}

/** The tools of a table stand under the one with the cursor. */
function TableHere({ editor }: { editor: Editor }): JSX.Element {
  const mark = useRef<HTMLSpanElement>(null);
  const line = useEditorState({ editor, selector: () => lineHere(editor.state) });
  const { top, height } = usePlace(editor, line.at, mark, 1);
  return (
    <>
      <span ref={mark} />
      {line.isTable ? <TableTools editor={editor} top={top + height + 6} /> : null}
    </>
  );
}

function Writing({ editor }: { editor: Editor }): JSX.Element {
  const { panel, setPanel, times } = usePanel(editor);
  // There is nothing to find words with here.
  useDeskKeys(editor, (asked) => (asked === 'link' ? setPanel(asked) : undefined));
  return (
    <>
      <S.Top>
        <Desk {...{ editor, panel, setPanel, times }}>
          <WordsToolbar {...{ editor, panel, setPanel }} />
        </Desk>
      </S.Top>
      <S.Scroll>
        <Words>
          <EditorContent editor={editor} />
          <TableHere editor={editor} />
        </Words>
      </S.Scroll>
    </>
  );
}

/** Words with a look, in a form: the editor of a lesson without its pictures, parts and chapters. */
export default function WordsEditor(props: WordsEditorProps): JSX.Element {
  const id = useId();
  const { label, hint, error } = props;
  const { editor, pasted, said } = useWords(props, id);
  return (
    <S.Field>
      <S.Label onClick={() => editor?.commands.focus()}>{label}</S.Label>
      <S.Box data-invalid={error ? '' : undefined}>{editor && <Writing editor={editor} />}</S.Box>
      {error ? <S.Wrong id={`${id}-error`}>{error}</S.Wrong> : null}
      <S.Notes>
        <PastedNote editor={editor} pasted={pasted} />
        {said ? <span role="status">{said}</span> : null}
      </S.Notes>
      <S.Hint id={`${id}-hint`}>{hint}</S.Hint>
    </S.Field>
  );
}
