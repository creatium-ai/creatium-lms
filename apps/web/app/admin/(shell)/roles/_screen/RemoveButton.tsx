'use client';

import { Button, ConfirmDialog } from '@open-lms/maker-ui';
import { useLayoutEffect, useRef, useState, type JSX } from 'react';
import { TouchSized } from '../../../_list/TouchSized';
import type { TakeQuestion } from '../../people/_copy/take-role';

type Confirmation = { question: TakeQuestion; onRemove: () => Promise<void> };

interface Control {
  /** Says what is removed and from whom, since every row's button reads "Remove". */
  label: string;
  question: TakeQuestion;
  loading: boolean;
  disabled?: boolean;
}

export type RemoveButtonProps = Control &
  (
    | { onRemove: Confirmation['onRemove']; prepare?: never }
    | { onRemove?: never; prepare: (current: () => boolean) => Promise<Confirmation | null> }
  );

function useConfirmation({ question, onRemove, prepare }: RemoveButtonProps) {
  const [reviewed, setReviewed] = useState<Confirmation | null>(null);
  const [reading, setReading] = useState(false);
  const pending = useRef<symbol | null>(null);
  useLayoutEffect(
    () => () => {
      pending.current = null;
    },
    [],
  );
  const ask = async (): Promise<void> => {
    if (!prepare) {
      setReviewed({ question, onRemove });
      return;
    }
    if (pending.current !== null) {
      return;
    }
    const request = Symbol();
    pending.current = request;
    const current = () => pending.current === request;
    setReading(true);
    const answer = await prepare(current);
    if (current()) {
      pending.current = null;
      setReviewed(answer);
      setReading(false);
    }
  };
  return { reviewed, reading, ask, close: () => setReviewed(null) };
}

/** Remove, on a row of people who hold a role: small in a wide page, a thumb's size on a phone. */
export function RemoveButton(props: RemoveButtonProps): JSX.Element {
  const { label, question, loading, disabled } = props;
  const { reviewed, reading, ask, close } = useConfirmation(props);
  const presented = reviewed?.question ?? question;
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
            loading={loading || reading}
            disabled={disabled}
            onClick={() => void ask()}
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
