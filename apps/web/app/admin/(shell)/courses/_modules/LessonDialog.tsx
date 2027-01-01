'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import { useId, type FormEvent, type JSX, type ReactNode, type RefObject } from 'react';
import { Form } from '../_form/styles';
import type { DraftItem, DraftModule } from './draft';
import { EDITOR_COPY as C } from './editor-copy';

export interface ItemDialogProps {
  /** The module it is in. */
  module: DraftModule;
  item: DraftItem;
  onSave: (item: DraftItem, module: DraftModule) => void;
  onClose: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

export interface LessonDialogProps extends Pick<ItemDialogProps, 'onClose' | 'returnFocus'> {
  /** Left out for a lesson. */
  title?: string;
  onSubmit: () => void;
  children: ReactNode;
}

/** The dialog that changes a lesson, around the fields that its kind has. */
export function LessonDialog(props: LessonDialogProps): JSX.Element {
  const { title = C.changeTitle, onSubmit, onClose, returnFocus, children } = props;
  const formId = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  return (
    <Dialog
      open
      dividers
      title={title}
      onClose={onClose}
      returnFocus={returnFocus}
      actions={
        <>
          <Button variant="tertiary" onClick={onClose}>
            {C.cancel}
          </Button>
          <Button type="submit" form={formId}>
            {C.save}
          </Button>
        </>
      }
    >
      <Form id={formId} noValidate data-in-dialog onSubmit={submit}>
        {children}
      </Form>
    </Dialog>
  );
}
