'use client';

import { ConfirmDialog, Notice } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { DELETE_COPY as C } from '../_copy/delete';
import * as S from './panel-styles';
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
  const [asking, setAsking] = useState(false);
  const confirm = async () => {
    await deleting.confirm();
    setAsking(false);
  };
  return (
    <>
      <S.DeleteButton variant="tertiary" onClick={() => setAsking(true)}>
        {C.action}
      </S.DeleteButton>
      <ConfirmDialog
        open={asking}
        tone="danger"
        onClose={() => setAsking(false)}
        onConfirm={() => void confirm()}
        title={C.title(title)}
        message={C.body}
        confirmLabel={C.action}
        loading={deleting.busy}
      />
    </>
  );
}

/** Why the course was not deleted. */
export function DeleteMessage({ refused }: Pick<Deleting, 'refused'>): JSX.Element | null {
  return refused === null ? null : (
    <Notice tone="warning" role="alert">
      {refused}
    </Notice>
  );
}
