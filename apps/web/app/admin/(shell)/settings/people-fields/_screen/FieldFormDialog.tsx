import type { OwnField } from '@open-lms/contracts';
import { Button, Dialog } from '@open-lms/maker-ui';
import { useId, type FormEvent, type JSX, type ReactNode } from 'react';
import { SavedByOthers } from '../../../../_form/SavedByOthers';
import { Form } from '../../sign-in/_screen/styles';
import type { Changes } from '../../sign-in/_screen/useChanges';
import { changeTitle, SAVE } from '../_copy/change';
import { ADD, CANCEL } from '../_copy/form';
import { FieldInputs } from './FieldInputs';
import { QuestionDialog } from './QuestionDialog';
import { useAddForm } from './useAddForm';
import { useChangeForm } from './useChangeForm';

interface FrameProps {
  open: boolean;
  title: string;
  copy: { submit: string; busy: string };
  isBusy: boolean;
  onSubmit: (event: FormEvent) => void;
  onClose: () => void;
  children: ReactNode;
}

function Frame(props: FrameProps): JSX.Element {
  const { open, title, copy, isBusy, onSubmit, onClose, children } = props;
  const formId = useId();
  return (
    <Dialog
      open={open}
      size="form"
      title={title}
      busy={isBusy}
      // A press beside the dialog must not lose what was typed.
      onClose={(reason) => (reason === 'scrim' ? undefined : onClose())}
      actions={
        <>
          <Button variant="tertiary" disabled={isBusy} onClick={onClose}>
            {CANCEL}
          </Button>
          <Button type="submit" form={formId} loading={isBusy} busyLabel={copy.busy}>
            {copy.submit}
          </Button>
        </>
      }
    >
      <Form id={formId} noValidate aria-label={title} onSubmit={onSubmit}>
        {children}
      </Form>
    </Dialog>
  );
}

export interface FieldFormProps {
  open: boolean;
  /** The names that other fields have. */
  others: readonly string[];
  changes: Changes;
  onClose: () => void;
}

/** Makes a field. */
export function AddField({ open, others, changes, onClose }: FieldFormProps): JSX.Element {
  const form = useAddForm({ others, changes, onDone: onClose });
  const frame = { open, title: ADD.title, copy: ADD, isBusy: changes.pending, onClose };
  return (
    <Frame {...frame} onSubmit={form.submit}>
      <FieldInputs form={form} field={null} />
    </Frame>
  );
}

/** Changes a field, and asks before that takes something from people. */
export function ChangeField(props: FieldFormProps & { field: OwnField }): JSX.Element {
  const { open, field, others, changes, onClose } = props;
  const form = useChangeForm({ field, others, changes, onDone: onClose });
  const { asked } = form;
  const title = changeTitle(field.name);
  const frame = { open, title, copy: SAVE, isBusy: changes.pending, onClose };
  return (
    <>
      <Frame {...frame} onSubmit={form.submit}>
        <FieldInputs form={form} field={field} />
        <SavedByOthers what="field" theirs={form.theirs} />
      </Frame>
      {asked ? (
        <QuestionDialog
          open={open}
          question={asked.question}
          busy={changes.pending}
          onConfirm={asked.confirm}
          onClose={form.forget}
        />
      ) : null}
    </>
  );
}
