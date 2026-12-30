import type { OwnField } from '@open-lms/contracts';
import { useState, type JSX } from 'react';
import type { Changes } from '../../sign-in/_screen/useChanges';
import { deleteFieldAction } from '../_actions/actions';
import type { InUse } from '../_actions/delete-field';
import { deletedText, deleteQuestion } from '../_copy/change';
import { reasonText } from '../_copy/reasons';
import { QuestionDialog } from './QuestionDialog';

export interface DeleteFieldProps {
  open: boolean;
  field: OwnField;
  /** Who had something in it when it was asked for. */
  use: InUse;
  changes: Changes;
  onClose: () => void;
}

/** Deletes a field with what people have in it, after saying how many they are. */
export function DeleteField(props: DeleteFieldProps): JSX.Element {
  const { open, field, use, changes, onClose } = props;
  const [others, setOthers] = useState<InUse | null>(null);
  const { people, peopleHash } = others ?? use;
  const confirm = async (): Promise<void> => {
    const seen = { revision: field.revision, ...(peopleHash && { peopleHash }) };
    const result = await changes.run(() => deleteFieldAction(field.id, seen));
    if (result?.kind === 'people') {
      setOthers(result);
      return;
    }
    onClose();
    if (result?.kind === 'deleted') {
      changes.say({ tone: 'done', text: deletedText(field.name) });
    } else if (result) {
      changes.say({ tone: 'problem', text: reasonText(result.reason, result.requestId) });
    }
  };
  return (
    <QuestionDialog
      open={open}
      question={deleteQuestion(field, people, others !== null)}
      busy={changes.pending}
      onConfirm={() => void confirm()}
      onClose={onClose}
    />
  );
}
