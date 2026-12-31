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
  const [reviewed, setReviewed] = useState<Pick<RemoveButtonProps, 'question' | 'onRemove'> | null>(
    null,
  );
  const presented = reviewed?.question ?? question;
  const close = () => setReviewed(null);
  const remove = async (): Promise<void> => {
    await reviewed?.onRemove();
    close();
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
            onClick={() => setReviewed({ question, onRemove })}
          >
            Remove
          </Button>
        )}
      </TouchSized>
      <ConfirmDialog
        open={reviewed !== null}
        tone="danger"
        title={presented.title}
        message={presented.message}
        confirmLabel={presented.confirm}
        loading={loading}
        onClose={close}
        onConfirm={() => void remove()}
      />
    </>
  );
}
