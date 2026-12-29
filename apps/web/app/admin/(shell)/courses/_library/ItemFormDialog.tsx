'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import { useId, type JSX, type RefObject } from 'react';
import { Problem } from '../_form/CourseForm';
import { Form } from '../_form/styles';
import { VisuallyHidden } from '../../../_ui/parts';
import { ItemFields } from './ItemFields';
import type { ItemForm } from './useAddItem';

export interface ItemFormDialogProps {
  title: string;
  description?: string;
  form: ItemForm;
  /** Why it was not saved, for a reason that is not one of the fields. */
  problem: string | null;
  submit: { label: string; busy: string };
  onClose: () => void;
  returnFocus?: RefObject<HTMLElement | null>;
}

/** The form of a library item in a popup, to add one or to change it. */
export function ItemFormDialog(props: ItemFormDialogProps): JSX.Element {
  const { title, description, form, problem, submit, onClose, returnFocus } = props;
  const formId = useId();
  return (
    <Dialog
      open
      title={title}
      description={description}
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
          busyLabel={submit.busy}
        >
          {submit.label}
        </Button>
      }
    >
      <Form
        id={formId}
        noValidate
        data-in-dialog
        onSubmit={(event) => {
          event.preventDefault();
          void form.submit();
        }}
      >
        <ItemFields {...form} />
        <Problem text={problem} />
        <VisuallyHidden role="status">{form.busy ? submit.busy : ''}</VisuallyHidden>
      </Form>
    </Dialog>
  );
}
