'use client';

import { ConfirmDialog, Notice } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { DELETE_COPY as C } from '../_copy/delete';
import * as S from './panel-styles';
import type { CourseState } from './model';
import { useAnswerInView } from './use-answer-in-view';
import type { Deleting } from './useDeleteCourse';

/**
 * Deletes the course for good, after asking. It is offered for every course: not everyone who may
 * delete one may see who is enrolled, so only the API can say whether it may go.
 */
export function DeleteCourse({
  title,
  deleting,
}: {
  title: string;
  deleting: Deleting;
}): JSX.Element {
  // As it was when the question opened: the page can read the course again behind it.
  const [asked, setAsked] = useState<{ title: string; published: boolean } | null>(null);
  const confirm = async () => {
    if (asked !== null) {
      await deleting.confirm(asked.published);
      setAsked(null);
    }
  };
  return (
    <>
      <S.DeleteButton
        variant="tertiary"
        onClick={() => setAsked({ title, published: deleting.published })}
      >
        {C.action}
      </S.DeleteButton>
      <ConfirmDialog
        open={asked !== null}
        tone="danger"
        onClose={() => setAsked(null)}
        onConfirm={() => void confirm()}
        title={C.title(asked?.title ?? title)}
        message={C.body}
        confirmLabel={C.action}
        loading={deleting.busy}
      />
    </>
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
