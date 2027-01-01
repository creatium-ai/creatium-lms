'use client';

import { Button, TextArea, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import styles from './community.module.css';
import type { Writing } from './useWriting';

interface WriteFormProps {
  writing: Writing;
  /** What the field for the text is called, and what stands in it while it is empty. */
  text: { label: string; placeholder: string };
  hasTitle: boolean;
  button: string;
  busy: boolean;
  error: string | null;
  onSubmit: () => void;
  /** Left out for a form that is always there. */
  onClose?: () => void;
}

type Buttons = Pick<WriteFormProps, 'button' | 'busy' | 'onClose'> & { isReady: boolean };

const Actions = ({ button, busy, isReady, onClose }: Buttons): JSX.Element => (
  <div className={styles.buttons}>
    {onClose === undefined ? null : (
      <Button variant="secondary" disabled={busy} onClick={onClose}>
        Cancel
      </Button>
    )}
    <Button type="submit" loading={busy} disabled={!isReady}>
      {button}
    </Button>
  </div>
);

/** A post, a reply, or a change to one of them. */
export function WriteForm(props: WriteFormProps): JSX.Element {
  const { writing, text, hasTitle, button, busy, error, onSubmit, onClose } = props;
  const { words, set, errors, isReady } = writing;
  return (
    <form
      className={styles.write}
      onSubmit={(event) => {
        event.preventDefault();
        if (isReady && !busy) {
          onSubmit();
        }
      }}
    >
      {hasTitle ? (
        <TextField
          label="Title"
          placeholder="What is it about?"
          autoFocus
          value={words.title}
          readOnly={busy}
          error={errors.title}
          onChange={(event) => set({ title: event.target.value })}
        />
      ) : null}
      <TextArea
        label={text.label}
        placeholder={text.placeholder}
        rows={3}
        autoFocus={!hasTitle && onClose !== undefined}
        value={words.text}
        readOnly={busy}
        error={errors.text}
        onChange={(event) => set({ text: event.target.value })}
      />
      {error === null ? null : <p role="alert">{error}</p>}
      <Actions {...{ button, busy, isReady, onClose }} />
    </form>
  );
}
