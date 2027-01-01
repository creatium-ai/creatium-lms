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
interface NewPostProps {
  /** The course whose posts it goes to. */
  courseId?: string;
  onClose: () => void;
}

export function NewPost({ courseId, onClose }: NewPostProps): JSX.Element {
  const writing = useWriting(NOTHING, true);
  const { busy, error, run } = useChange();
  const submit = () => {
    const id = writing.idOf();
    void run(() => post({ id, courseId, ...writing.sent }), { to: postPath(id) });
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
