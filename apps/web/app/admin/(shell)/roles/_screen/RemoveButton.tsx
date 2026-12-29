'use client';

import { Button, ConfirmDialog } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { TouchSized } from '../../../_list/TouchSized';
import type { TakeQuestion } from '../../people/_copy/take-role';

export interface RemoveButtonProps {
  /** Says what is removed and from whom, since every row's button reads "Remove". */
  label: string;
  /** Asked before anything is sent: a wrong tap may lock someone out of the admin area. */
  question: TakeQuestion;
  loading: boolean;
  /** Resolves once there is an answer, which the row or the list then says. */
  onRemove: () => Promise<void>;
}

/** Remove, on a row of people who hold a role: small in a wide page, a thumb's size on a phone. */
export function RemoveButton(props: RemoveButtonProps): JSX.Element {
  const { label, question, loading, onRemove } = props;
  const [open, setOpen] = useState(false);
  const remove = async (): Promise<void> => {
    await onRemove();
    setOpen(false);
  };
  return (
    <>
      <TouchSized>
        {(touch) => (
          <Button
            variant="secondary"
            size={touch ? 'lg' : 'sm'}
            aria-label={label}
            loading={loading}
            onClick={() => setOpen(true)}
          >
            Remove
          </Button>
        )}
      </TouchSized>
      <ConfirmDialog
        open={open}
        tone="danger"
        title={question.title}
        message={question.message}
        confirmLabel={question.confirm}
        loading={loading}
        onClose={() => setOpen(false)}
        onConfirm={() => void remove()}
      />
    </>
  );
}
