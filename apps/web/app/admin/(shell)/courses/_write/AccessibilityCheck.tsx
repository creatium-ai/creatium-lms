'use client';

import { styled } from '@mui/material/styles';
import { Button } from '@open-lms/maker-ui';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { useEffect, useMemo, useRef, type JSX, type Ref } from 'react';
import { accessibilityIssues, visitIssue, type Issue } from './accessibility';
import { lineHere } from './line-here';
import { WRITE_COPY as C } from './write-copy';
import { Panel, Quiet } from './write-styles';

const Summary = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  marginInlineEnd: 'auto',
  paddingInlineStart: theme.maker.space.xs,
  color: theme.maker.text.secondary,
}));

const Results = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  flex: '1 0 100%',
  gap: theme.maker.space.xxs,
  maxHeight: theme.maker.controlHeight.lg * 3,
  overflowY: 'auto',
  padding: theme.maker.space.xxs,
  boxSizing: 'border-box',
}));

interface WarningProps {
  editor: Editor;
  issues: Issue[];
  first: Ref<HTMLButtonElement>;
}

function Warnings({ editor, issues, first }: WarningProps): JSX.Element {
  const current = useEditorState({ editor, selector: () => lineHere(editor.state).at });
  return (
    <>
      {issues.length > 0 && (
        <Results>
          {issues.map((issue, index) => (
            <Quiet
              type="button"
              key={issue.at}
              ref={index === 0 ? first : undefined}
              onClick={() => visitIssue(editor, issue)}
            >
              {issue.label}
            </Quiet>
          ))}
        </Results>
      )}
      {issues.some(({ at, kind }) => kind === 'table' && at === current) && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => editor.chain().focus().toggleHeaderRow().run()}
        >
          Use first row as headers
        </Button>
      )}
    </>
  );
}

interface Props {
  editor: Editor;
  onClose: () => void;
}

export function AccessibilityCheck({ editor, onClose }: Props): JSX.Element {
  const doc = useEditorState({ editor, selector: () => editor.state.doc, equalityFn: Object.is });
  const issues = useMemo(() => accessibilityIssues(doc), [doc]);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
  }, []);
  const close = () => {
    onClose();
    editor.commands.focus();
  };
  return (
    <Panel
      aria-label={C.accessibility}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          close();
        }
      }}
    >
      <Summary role="status">
        {issues.length === 0
          ? 'No issues found.'
          : `${issues.length} accessibility ${issues.length === 1 ? 'issue' : 'issues'}`}
      </Summary>
      <Button
        ref={issues.length === 0 ? first : undefined}
        size="sm"
        variant="tertiary"
        onClick={close}
      >
        {C.close}
      </Button>
      <Warnings editor={editor} issues={issues} first={first} />
    </Panel>
  );
}
