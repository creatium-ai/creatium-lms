'use client';

import { ConfirmDialog, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { DELETE_COPY as C } from '../_copy/delete';
import type { CourseState } from './model';
import { useLast } from './section-parts';
import { useAnswerInView } from './use-answer-in-view';
import type { Deleting } from './useDeleteCourse';

export interface DeleteRequest {
  title: string;
  published: boolean;
}

export function DeleteCourse({
  asked,
  deleting,
  close,
}: {
  asked: DeleteRequest | null;
  deleting: Deleting;
  close: () => void;
}): JSX.Element {
  const title = useLast(asked?.title);
  const confirm = async () => {
    if (asked !== null) {
      await deleting.confirm(asked.published);
      close();
    }
  };
  return (
    <ConfirmDialog
      open={asked !== null}
      tone="danger"
      onClose={close}
      onConfirm={() => void confirm()}
      title={C.title(title)}
      message={C.body}
      confirmLabel={C.action}
      loading={deleting.busy}
    />
  );
}

interface DeleteMessageProps extends Pick<Deleting, 'refused'> {
  /** That of the course: once it is published, the page gets a button above this. */
  state: CourseState;
}

/** Why the course was not deleted. It comes under the button, so it is brought into view. */
export function DeleteMessage({ refused, state }: DeleteMessageProps): JSX.Element | null {
  const place = useAnswerInView(refused, state);
  return refused === null ? null : (
    <div role="alert" ref={place}>
      <Notice tone="warning">{refused}</Notice>
    </div>
  );
}
