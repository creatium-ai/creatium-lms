'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useLast } from '../_course/section-parts';
import type { LearnerRow } from '../_learners/model';
import { MARK_COPY as C, undoTitle } from './mark-copy';
import { MarkComplete } from './MarkComplete';
import type { Marks } from './useMarks';

interface MarkDialogsProps {
  marks: Marks;
  /** The learners on the page, as it has them now. */
  rows: readonly LearnerRow[];
}

/** The two questions about a mark: making it, and taking it back. */
export function MarkDialogs({ marks, rows }: MarkDialogsProps): JSX.Element {
  const { marking, undoing, busy, close } = marks;
  // The name stays while the dialog goes away.
  const name = useLast(undoing?.name);
  return (
    <>
      {marking ? (
        <MarkComplete
          name={marking.name}
          now={(rows.find(({ key }) => key === marking.key) ?? marking).mark}
          send={(mark, was) => marks.send(marking, mark, was)}
          onMarked={() => marks.onMarked(marking)}
          onClose={close}
        />
      ) : null}
      <ConfirmDialog
        open={undoing !== null}
        onClose={close}
        onConfirm={() => void marks.takeBack()}
        title={undoTitle(name)}
        message={C.undoBody}
        confirmLabel={C.undo}
        loading={busy}
      />
    </>
  );
}
