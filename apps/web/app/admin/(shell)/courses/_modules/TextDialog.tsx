'use client';

import { canBeSeen, MAX_OUTLINE_TEXT_LENGTH } from '@open-lms/contracts';
import { Button, Dialog, TextArea } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import { Form } from '../_form/styles';
import { itemAt } from './changes';
import type { Asking } from './asking';
import { calledIn, type Draft } from './draft';
import { EDITOR_COPY as C } from './editor-copy';
import type { Editor } from './useEditor';

interface TextDialogProps {
  draft: Draft;
  editor: Editor;
  asking: Extract<Asking, { kind: 'text' }>;
}

/** The text that is there, and where it is. Undefined once its lesson or module is gone. */
function aboutOf(draft: Draft, { of, key }: TextDialogProps['asking']) {
  if (of === 'item') {
    const item = itemAt(draft, key);
    return item && { text: item.textAbove, title: C.textAboveTitle(item.title) };
  }
  const module = draft.find((one) => one.key === key);
  return module && { text: module.textBelow, title: C.textBelowTitle(calledIn(draft, module)) };
}

/** As it is stored: a paste can bring characters that are refused. Null for an empty one. */
function asStored(typed: string): string | null {
  const text = typed
    .replace(/\r\n?/g, '\n')
    .replace(/[^\P{Cc}\n\t]/gu, '')
    .trim();
  return canBeSeen(text) ? text : null;
}

/** Writes the text before a lesson, or after the last one of a module. */
export function TextDialog({ draft, editor, asking }: TextDialogProps): JSX.Element | null {
  const about = aboutOf(draft, asking);
  return about ? <Asked {...{ editor, asking, about }} /> : null;
}

function Buttons({ formId, onCancel }: { formId: string; onCancel: () => void }): JSX.Element {
  return (
    <>
      <Button variant="tertiary" onClick={onCancel}>
        {C.cancel}
      </Button>
      <Button type="submit" form={formId}>
        {C.save}
      </Button>
    </>
  );
}

interface AskedProps extends Omit<TextDialogProps, 'draft'> {
  about: { text?: string | null; title: string };
}

function Asked({ editor, asking, about }: AskedProps): JSX.Element {
  const formId = useId();
  const [text, setText] = useState(about.text ?? '');
  return (
    <Dialog
      open
      phone="full"
      title={about.title}
      description={C.textLead}
      onClose={editor.close}
      returnFocus={editor.back}
      actions={<Buttons formId={formId} onCancel={editor.close} />}
    >
      <Form
        id={formId}
        data-in-dialog
        onSubmit={(event) => {
          event.preventDefault();
          editor.writeText(asking.of, asking.key, asStored(text));
        }}
      >
        <TextArea
          label={C.text}
          hint={about.text ? C.textEmpty : undefined}
          placeholder={C.textExample}
          rows={5}
          maxLength={MAX_OUTLINE_TEXT_LENGTH}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </Form>
    </Dialog>
  );
}
