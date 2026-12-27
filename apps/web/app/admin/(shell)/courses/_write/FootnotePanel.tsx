'use client';

import { MAX_FOOTNOTE_LENGTH } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import type { Editor } from '@tiptap/core';
import type { JSX } from 'react';
import { usePart } from './use-part';
import { WRITE_COPY as C } from './write-copy';
import { Field, Panel, Quiet } from './write-styles';

interface FootnotePanelProps {
  editor: Editor;
  onClose: () => void;
}

/** What a footnote says. */
export function FootnotePanel(props: FootnotePanelProps): JSX.Element {
  const { isNew, typed, setTyped, submit, cancel } = usePart({
    ...props,
    name: 'footnote',
    key: 'text',
  });
  return (
    <Panel onSubmit={submit} aria-label={C.footnote}>
      <Field
        autoFocus={isNew}
        aria-label={C.footnoteText}
        placeholder={C.footnoteText}
        maxLength={MAX_FOOTNOTE_LENGTH}
        value={typed}
        onChange={({ target }) => setTyped(target.value)}
      />
      <Button type="submit" size="sm">
        {isNew ? C.add : C.change}
      </Button>
      <Quiet type="button" onClick={cancel}>
        {C.cancel}
      </Quiet>
    </Panel>
  );
}
