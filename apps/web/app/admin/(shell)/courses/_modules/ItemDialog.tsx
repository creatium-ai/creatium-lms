'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import { useId, type FormEvent, type JSX, type RefObject } from 'react';
import { Form } from '../_form/styles';
import type { DraftItem, DraftModule } from './draft';
import { EDITOR_COPY as C } from './editor-copy';
import { ItemFields } from './ItemFields';
import { useItemForm } from './useItemForm';

export interface ItemDialogProps {
  /** The module it is in. */
  module: DraftModule;
  item: DraftItem;
  onSave: (item: DraftItem, module: DraftModule) => void;
  onClose: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

/** Changes a lesson that is there: its name, and what it opens where that is an address. */
export function ItemDialog(props: ItemDialogProps): JSX.Element {
  const { module, item, onSave, onClose, returnFocus } = props;
  const formId = useId();
  const form = useItemForm({ item, onSave: (next) => onSave(next, module) });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    form.submit();
  };
  return (
    <Dialog
      open
      dividers
      title={C.changeTitle}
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
        <ItemFields form={form} item={item} />
      </Form>
    </Dialog>
  );
}
