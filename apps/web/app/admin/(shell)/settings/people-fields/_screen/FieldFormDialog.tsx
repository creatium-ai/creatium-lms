import { Button, Dialog } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { Form } from '../../sign-in/_screen/styles';
import type { Changes } from '../../sign-in/_screen/useChanges';
import { ADD, CANCEL, FOR_NOW } from '../_copy/form';
import { FieldInputs } from './FieldInputs';
import { Soft } from './styles';
import { useFieldForm } from './useFieldForm';

export interface FieldFormDialogProps {
  open: boolean;
  /** The names that other fields have. */
  others: readonly string[];
  changes: Changes;
  onClose: () => void;
}

/** Makes a field. */
export function FieldFormDialog(props: FieldFormDialogProps): JSX.Element {
  const { open, others, changes, onClose } = props;
  const formId = useId();
  const form = useFieldForm({ others, changes, onDone: onClose });
  return (
    <Dialog
      open={open}
      size="form"
      title={ADD.title}
      busy={changes.pending}
      // A press beside the dialog must not lose what was typed.
      onClose={(reason) => (reason === 'scrim' ? undefined : onClose())}
      actions={
        <>
          <Button variant="tertiary" disabled={changes.pending} onClick={onClose}>
            {CANCEL}
          </Button>
          <Button type="submit" form={formId} loading={changes.pending} busyLabel={ADD.busy}>
            {ADD.submit}
          </Button>
        </>
      }
    >
      <Form id={formId} noValidate aria-label={ADD.title} onSubmit={form.submit}>
        <FieldInputs form={form} />
        <Soft>{FOR_NOW}</Soft>
      </Form>
    </Dialog>
  );
}
