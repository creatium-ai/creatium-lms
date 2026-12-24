'use client';

import type { LibraryKind } from '@open-lms/contracts';
import { Button, Dialog } from '@open-lms/maker-ui';
import { useId, type JSX, type RefObject } from 'react';
import { failureText } from '../_copy/reasons';
import { Problem } from '../_form/CourseForm';
import { Form } from '../_form/styles';
import { ITEM_COPY as C, ITEM_TITLE, NOT_ADDED } from './copy';
import { ItemFields } from './ItemFields';
import { useAddItem } from './useAddItem';

export interface AddItemDialogProps {
  kind: LibraryKind;
  onAdded: (title: string) => void;
  onClose: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

/** Asks what to add to the library: something that exists already, by its address. */
export function AddItemDialog(props: AddItemDialogProps): JSX.Element {
  const { kind, onAdded, onClose, returnFocus } = props;
  const formId = useId();
  const { problem, submit, ...form } = useAddItem(kind, onAdded);
  return (
    <Dialog
      open
      title={ITEM_TITLE[kind]}
      busy={form.busy}
      onClose={onClose}
      returnFocus={returnFocus}
      actions={
        <Button
          type="submit"
          form={formId}
          size="lg"
          fullWidth
          loading={form.busy}
          busyLabel={C.adding}
        >
          {C.add}
        </Button>
      }
    >
      <Form
        id={formId}
        noValidate
        data-in-dialog
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <ItemFields {...form} />
        <Problem text={problem ? failureText(problem, NOT_ADDED) : null} />
      </Form>
    </Dialog>
  );
}
