'use client';

import { Button, Dialog, Notice } from '@open-lms/maker-ui';
import { useId, type FormEvent, type JSX, type ReactNode } from 'react';
import { Form } from '../../sign-in/_screen/styles';
import { Controls } from '../_screen/styles';
import * as C from './copy';

export interface FormDialogProps {
  open: boolean;
  title: string;
  copy: { lead: string; submit: string; busy: string };
  pending: boolean;
  problem: string | null;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** A short form in a dialog. */
export function FormDialog(props: FormDialogProps): JSX.Element {
  const { open, title, copy, pending, problem, onSubmit, onClose, children } = props;
  const formId = useId();
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    onSubmit();
  };
  return (
    <Dialog
      open={open}
      dividers
      title={title}
      description={copy.lead}
      busy={pending}
      // A press beside the dialog must not lose what was typed.
      onClose={(reason) => (reason === 'scrim' ? undefined : onClose())}
      actions={
        <>
          <Button variant="tertiary" disabled={pending} onClick={onClose}>
            {C.CANCEL}
          </Button>
          <Button type="submit" form={formId} loading={pending} busyLabel={copy.busy}>
            {copy.submit}
          </Button>
        </>
      }
    >
      <Form id={formId} noValidate aria-label={title} onSubmit={submit}>
        <Controls disabled={pending}>{children}</Controls>
        {problem ? (
          <Notice tone="warning" role="alert">
            {problem}
          </Notice>
        ) : null}
      </Form>
    </Dialog>
  );
}
