'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { namesOf } from '../../../../_mcp/assistants.data';
import { ConnectSteps } from '../../../../_mcp/ConnectSteps';
import type { ConnectOffer } from '../../../../_mcp/offer';
import { AdminIcon } from '../../../_ui/AdminIcon';
import { EDIT_WITH, exampleFor } from '../_copy/edit-with-assistant';
import { Way } from './EditWithAssistant.styles';

export interface EditWithAssistantProps extends ConnectOffer {
  /** The course the example is about. */
  title: string;
  lessons: number;
  published: boolean;
}

/** Leads to the person's own assistant: how to connect it, and what to ask about this course. */
export function EditWithAssistant(props: EditWithAssistantProps): JSX.Element {
  const { url, assistants, title, lessons, published } = props;
  const [open, setOpen] = useState(false);
  const name = EDIT_WITH.title(namesOf(assistants));
  const close = () => setOpen(false);
  return (
    <>
      <Way type="button" onClick={() => setOpen(true)}>
        <AdminIcon name="sparkle" size={18} />
        {name}
      </Way>
      <Dialog
        open={open}
        onClose={close}
        title={name}
        description={published ? EDIT_WITH.leadLive : EDIT_WITH.lead}
        size="form"
        phone="sheet"
        actions={<Button onClick={close}>{EDIT_WITH.done}</Button>}
      >
        <ConnectSteps url={url} assistants={assistants} example={exampleFor(title, lessons)} />
      </Dialog>
    </>
  );
}
