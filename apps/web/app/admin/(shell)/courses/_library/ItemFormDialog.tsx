'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import { useId, type JSX, type ReactNode, type RefObject } from 'react';
import { Problem } from '../_form/CourseForm';
import { Form } from '../_form/styles';
import { VisuallyHidden } from '../../../_ui/parts';
import { ItemFields } from './ItemFields';
import type { ItemForm } from './useAddItem';

export interface ItemFormDialogProps {
  title: string;
  description?: string;
  form: ItemForm;
  /** What stands over the fields, such as the file to choose. */
  first?: ReactNode;
  /** Something it cannot do without is still missing. */
  isUnready?: boolean;
  /** Why it was not saved, for a reason that is not one of the fields. */
  problem: string | null;
  submit: { label: string; busy: string };
  onClose: () => void;
  returnFocus?: RefObject<HTMLElement | null>;
}

type SubmitProps = Pick<ItemFormDialogProps, 'form' | 'isUnready'> & {
  formId: string;
  words: ItemFormDialogProps['submit'];
};

const Submit = ({ formId, form, isUnready, words }: SubmitProps): JSX.Element => (
  <Button
    type="submit"
    form={formId}
    size="lg"
    fullWidth
    disabled={isUnready}
    loading={form.busy}
    busyLabel={words.busy}
  >
    {words.label}
  </Button>
);

/** The form of a library item in a popup, to add one or to change it. */
export function ItemFormDialog(props: ItemFormDialogProps): JSX.Element {
  const { title, description, form, first, isUnready, problem, submit, onClose, returnFocus } =
    props;
  const formId = useId();
  return (
    <Dialog
      open
      title={title}
      description={description}
      busy={form.busy}
      onClose={onClose}
      returnFocus={returnFocus}
      actions={<Submit {...{ formId, form, isUnready }} words={submit} />}
    >
      <Form
        id={formId}
        noValidate
        data-in-dialog
        onSubmit={(event) => {
          event.preventDefault();
          if (!isUnready) {
            void form.submit();
          }
        }}
      >
        {first}
        <ItemFields {...form} />
        <Problem text={problem} />
        <VisuallyHidden role="status">{form.busy ? submit.busy : ''}</VisuallyHidden>
      </Form>
    </Dialog>
  );
}
