'use client';

import type { Editor } from '@tiptap/core';
import type { Mark } from '@tiptap/pm/model';
import { AllSelection, TextSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { useEffect, useState, type JSX } from 'react';
import { Tool } from '../Tool';

interface Roller {
  marks: readonly Mark[];
  repeat: boolean;
}

function paint(editor: Editor, marks: readonly Mark[]): boolean {
  const { selection, tr } = editor.state;
  if (
    !editor.isEditable ||
    selection.empty ||
    !(selection instanceof TextSelection || selection instanceof AllSelection)
  ) {
    return false;
  }
  const { from, to } = selection;
  tr.removeMark(from, to);
  for (const mark of marks) {
    tr.addMark(from, to, mark);
  }
  editor.view.dispatch(tr);
  return true;
}

// Dragging and Shift+Arrow each produce a sequence of partial selections.
function track(editor: Editor, roller: Roller, stop: () => void) {
  let choosing = false;
  let changed = false;
  const finish = () => {
    choosing = false;
    if (changed && paint(editor, roller.marks) && !roller.repeat) {
      stop();
    }
    changed = false;
  };
  const select = () => {
    changed = true;
    if (!choosing) {
      finish();
    }
  };
  const start = () => (choosing = true);
  const keyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      stop();
    } else if (event.key === 'Shift') {
      start();
    }
  };
  const keyUp = (event: KeyboardEvent) => {
    if (event.key === 'Shift') {
      finish();
    }
  };
  return { start, finish, select, keyDown, keyUp };
}

function listen(editor: Editor, roller: Roller, stop: () => void) {
  const events = new AbortController();
  const options = { signal: events.signal, capture: true };
  const { start, finish, select, keyDown, keyUp } = track(editor, roller, stop);
  editor.on('selectionUpdate', select);
  editor.view.dom.addEventListener('pointerdown', start, options);
  document.addEventListener('pointerup', finish, options);
  document.addEventListener('pointercancel', finish, options);
  document.addEventListener('keydown', keyDown, options);
  document.addEventListener('keyup', keyUp, options);
  return () => {
    events.abort();
    editor.off('selectionUpdate', select);
  };
}

export function useRoller(editor: Editor): JSX.Element {
  const [roller, setRoller] = useState<Roller | null>(null);
  const editable = useEditorState({ editor, selector: () => editor.isEditable });
  useEffect(() => {
    if (!editable) {
      setRoller(null);
    } else if (roller) {
      return listen(editor, roller, () => setRoller(null));
    }
  }, [editor, editable, roller]);
  const start = (repeat: boolean) => {
    const { storedMarks, selection } = editor.state;
    setRoller({ marks: storedMarks ?? selection.$head.marks(), repeat });
    editor.view.focus();
  };
  return (
    <Tool
      name="paint"
      disabled={!editable}
      isOn={roller !== null}
      onClick={(event) => {
        if (event.detail < 2) {
          if (roller) {
            setRoller(null);
          } else {
            start(false);
          }
        }
      }}
      onDoubleClick={() => start(true)}
    />
  );
}
