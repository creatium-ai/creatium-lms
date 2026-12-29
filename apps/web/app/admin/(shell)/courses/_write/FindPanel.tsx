'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { useEffect, useState, type FormEvent, type KeyboardEvent, type JSX } from 'react';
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
  const { found, at, replaced } = useEditorState({ editor, selector: () => foundIn(editor) });
  useEffect(() => find(editor, { text, isExact }), [editor, text, isExact]);
  useEffect(
    () => () => {
      if (!editor.isDestroyed) {
        find(editor, { text: '', isExact: false });
      }
    },
    [editor],
  );
  const said = replaced === undefined ? foundText(at + 1, found.length) : replacedText(replaced);
  return {
    ...{ text, typed: setText, isExact, setExact, other, setOther },
    said: text === '' ? '' : said,
    hasFound: found.length > 0,
    all: () => replaceAll(editor, other),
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

function findKey(event: KeyboardEvent, editor: Editor, leave: () => void): void {
  if (event.nativeEvent.isComposing) {
    return;
  }
  if (event.key === 'Escape') {
    leave();
  } else if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
    event.preventDefault();
    event.stopPropagation();
    findNext(editor, event.shiftKey ? -1 : 1);
  }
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
      onKeyDown={(event) => findKey(event, editor, leave)}
      aria-label={C.find}
    >
      <FieldRow>
        <Field
          data-find-input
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
