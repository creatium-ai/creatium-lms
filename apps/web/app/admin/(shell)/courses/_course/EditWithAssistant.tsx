'use client';

import { Button, Dialog, Notice } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { namesOf } from '../../../../_mcp/assistants.data';
import { ConnectSteps } from '../../../../_mcp/ConnectSteps';
import { AdminIcon } from '../../../_ui/AdminIcon';
import { EDIT_WITH, exampleFor } from '../_copy/edit-with-assistant';
import type { AssistantOffer } from './assistants';
import * as S from './EditWithAssistant.styles';

export interface EditWithAssistantProps extends AssistantOffer {
  /** The course the example is about. */
  title: string;
  lessons: number;
}

/** Leads to the person's own assistant: how to connect it, and what to ask about this course. */
export function EditWithAssistant(props: EditWithAssistantProps): JSX.Element {
  const { url, assistants, title, lessons } = props;
  const [open, setOpen] = useState(false);
  const name = EDIT_WITH.title(namesOf(assistants));
  const close = () => setOpen(false);
  return (
    <>
      <S.Way type="button" onClick={() => setOpen(true)}>
        <AdminIcon name="sparkle" size={18} />
        {name}
      </S.Way>
      <Dialog
        open={open}
        onClose={close}
        title={name}
        description={EDIT_WITH.lead}
        size="form"
        phone="sheet"
        actions={<Button onClick={close}>{EDIT_WITH.done}</Button>}
      >
        <S.Body>
          <ConnectSteps url={url} assistants={assistants} example={exampleFor(title, lessons)} />
          <Notice tone="info">{EDIT_WITH.limit}</Notice>
        </S.Body>
      </Dialog>
    </>
  );
}
