import { ConfirmDialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { Question } from '../_copy/change';
import { Lines } from './styles';

export interface QuestionDialogProps {
  open: boolean;
  question: Question;
  /** The yes is on its way. */
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/** Asks before something goes for good. */
export function QuestionDialog(props: QuestionDialogProps): JSX.Element {
  const { open, question, busy, onConfirm, onClose } = props;
  const { title, message, lines, confirm } = question;
  return (
    <ConfirmDialog
      open={open}
      tone="danger"
      phone="sheet"
      title={title}
      message={message}
      confirmLabel={confirm}
      loading={busy}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      {lines.length > 0 ? (
        <Lines>
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </Lines>
      ) : null}
    </ConfirmDialog>
  );
}
