'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { Form } from '../../sign-in/_screen/styles';
import { SavedByOthers } from '../../../../_form/SavedByOthers';
import type { Changes } from '../../sign-in/_screen/useChanges';
import { addedTitle, ADDRESSES_LEAD } from '../_copy/connect';
import * as C from '../_copy/form';
import { CANCEL, DONE, SAID } from '../_copy/screen';
import type { OutsideTool } from '../_state/tool';
import { NewAddresses } from './Addresses';
import { ToolFields } from './ToolFields';
import { Controls } from './styles';
import { useToolForm } from './useToolForm';

export interface ToolFormDialogProps {
  open: boolean;
  /** The tool to change; null to add one. */
  tool: OutsideTool | null;
  sharesPersonData: boolean;
  changes: Changes;
  onClose: () => void;
}

interface AskProps {
  formId: string;
  copy: typeof C.ADD | typeof C.EDIT;
  busy: boolean;
  onCancel: () => void;
}

function Ask({ formId, copy, busy, onCancel }: AskProps): JSX.Element {
  return (
    <>
      <Button variant="tertiary" disabled={busy} onClick={onCancel}>
        {CANCEL}
      </Button>
      <Button type="submit" form={formId} loading={busy} busyLabel={copy.busy}>
        {copy.submit}
      </Button>
    </>
  );
}

/** Adds a tool and then shows our addresses for it, or changes one. */
export function ToolFormDialog(props: ToolFormDialogProps): JSX.Element {
  const { open, tool, sharesPersonData, changes, onClose } = props;
  const formId = useId();
  const form = useToolForm({ tool, changes, onChanged: onClose });
  const copy = form.tool ? C.EDIT : C.ADD;
  const finish = (): void => {
    if (form.added) {
      changes.say({ tone: 'done', text: SAID.added });
    }
    onClose();
  };
  return (
    <Dialog
      open={open}
      dividers
      title={form.added ? addedTitle(form.added.name) : copy.title}
      description={form.added ? ADDRESSES_LEAD : copy.lead}
      busy={changes.pending}
      // A press beside the dialog must not lose what was typed.
      onClose={(reason) => (reason === 'scrim' && !form.added ? undefined : finish())}
      actions={
        form.added ? (
          <Button onClick={finish}>{DONE}</Button>
        ) : (
          <Ask formId={formId} copy={copy} busy={changes.pending} onCancel={onClose} />
        )
      }
    >
      {form.added ? (
        <NewAddresses tool={form.added} />
      ) : (
        <Form id={formId} noValidate aria-label={copy.title} onSubmit={form.submit}>
          <Controls disabled={changes.pending}>
            <ToolFields form={form} tool={form.tool} sharesPersonData={sharesPersonData} />
          </Controls>
          <SavedByOthers what="tool" theirs={form.theirs} />
        </Form>
      )}
    </Dialog>
  );
}
