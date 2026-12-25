'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { useEffect, useState, type FormEvent, type JSX } from 'react';
import { find, findNext, foundIn, replaceAll, replaceNow } from './find';
import { FieldRow, Told } from './find-styles';
import { Tool } from './Tool';
import { Field, Panel, Quiet } from './write-styles';
import { foundText, replacedText, WRITE_COPY as C } from './write-copy';

interface FindPanelProps {
  editor: Editor;
  onClose: () => void;
}

/** What is looked for and what takes its place. Leaving it takes the marks off the page. */
function useFind(editor: Editor) {
  const [text, setText] = useState('');
  const [isExact, setExact] = useState(false);
  const [other, setOther] = useState('');
  const [replaced, setReplaced] = useState<number | null>(null);
  const { found, at } = useEditorState({ editor, selector: () => foundIn(editor) });
  useEffect(() => find(editor, { text, isExact }), [editor, text, isExact]);
  useEffect(
    () => () => {
      if (!editor.isDestroyed) {
        find(editor, { text: '', isExact: false });
      }
    },
    [editor],
  );
  const typed = (value: string) => {
    setReplaced(null);
    setText(value);
  };
  const said = replaced === null ? foundText(at + 1, found.length) : replacedText(replaced);
  return {
    ...{ text, typed, isExact, setExact, other, setOther },
    said: text === '' ? '' : said,
    hasFound: found.length > 0,
    all: () => setReplaced(replaceAll(editor, other)),
  };
}
type Finding = ReturnType<typeof useFind>;

function Replacing({ editor, finding }: { editor: Editor; finding: Finding }): JSX.Element {
  const { other, setOther, hasFound, all } = finding;
  return (
    <FieldRow>
      <Field
        aria-label={C.replaceWith}
        placeholder={C.replaceWith}
        value={other}
        onChange={({ target }) => setOther(target.value)}
      />
      <Quiet type="button" disabled={!hasFound} onClick={() => replaceNow(editor, other)}>
        {C.replace}
      </Quiet>
      <Quiet type="button" disabled={!hasFound} onClick={all}>
        {C.replaceAll}
      </Quiet>
    </FieldRow>
  );
}

/** Looks for words in the page, and puts others in their place. */
export function FindPanel({ editor, onClose }: FindPanelProps): JSX.Element {
  const finding = useFind(editor);
  const { text, typed, isExact, setExact, said, hasFound } = finding;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    findNext(editor, 1);
  };
  const leave = () => {
    onClose();
    editor.commands.focus();
  };
  return (
    <Panel
      onSubmit={submit}
      onKeyDown={(event) => (event.key === 'Escape' ? leave() : undefined)}
      aria-label={C.find}
    >
      <FieldRow>
        <Field
          autoFocus
          aria-label={C.find}
          placeholder={C.find}
          value={text}
          onChange={({ target }) => typed(target.value)}
        />
        <Told role="status">{said}</Told>
        <Tool name="previous" disabled={!hasFound} onClick={() => findNext(editor, -1)} />
        <Tool name="next" disabled={!hasFound} onClick={() => findNext(editor, 1)} />
        <Tool name="exact" isOn={isExact} onClick={() => setExact(!isExact)} />
        <Quiet type="button" onClick={leave}>
          {C.close}
        </Quiet>
      </FieldRow>
      <Replacing editor={editor} finding={finding} />
    </Panel>
  );
}
