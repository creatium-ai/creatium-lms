'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useLast } from '../_course/section-parts';
import { MARK_COPY as C, takeBackBody, takeBackTitle } from './mark-copy';
import { MarkComplete } from './MarkComplete';
import type { Marks } from './useMarks';

/** The two questions about a mark: making it, and taking it back. */
export function MarkDialogs({ marks }: { marks: Marks }): JSX.Element {
  const { marking, undoing, busy, close } = marks;
  // The name stays while the dialog goes away.
  const name = useLast(undoing?.name);
  return (
    <>
      {marking ? (
        <MarkComplete
          name={marking.name}
          send={(mark) => marks.send(marking, mark)}
          onMarked={() => marks.onMarked(marking)}
          onClose={close}
        />
      ) : null}
      <ConfirmDialog
        open={undoing !== null}
        onClose={close}
        onConfirm={() => void marks.takeBack()}
        title={takeBackTitle(name)}
        message={takeBackBody(name)}
        confirmLabel={C.takeBack}
        loading={busy}
      />
    </>
  );
}
