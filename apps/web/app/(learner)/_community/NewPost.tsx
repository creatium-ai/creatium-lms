'use client';

import type { JSX } from 'react';
import { postPath } from '../_ui/routes';
import { post } from './actions';
import { useChange } from './useChange';
import { useWriting } from './useWriting';
import { WriteForm } from './WriteForm';

const NOTHING = { title: '', text: '' };
const TEXT = { label: 'Text', placeholder: 'Write your question or idea' };

/** Writes a post, and opens it. */
export function NewPost({ onClose }: { onClose: () => void }): JSX.Element {
  const writing = useWriting(NOTHING, true);
  const { busy, error, run } = useChange();
  const submit = () => {
    const id = writing.idOf();
    void run(() => post({ id, ...writing.sent }), { to: postPath(id) });
  };
  return (
    <WriteForm
      writing={writing}
      text={TEXT}
      hasTitle
      button="Post"
      busy={busy}
      error={error}
      onSubmit={submit}
      onClose={onClose}
    />
  );
}
