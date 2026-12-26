'use client';

import { useState, type JSX } from 'react';
import { TouchButton } from '../../../_ui/TouchButton';
import { AssignDialog } from './AssignDialog';
import { ASSIGN_COPY as C, givenText } from './assign-copy';
import type { GroupAudience } from './AssignSubject';

export interface GiveCourseProps {
  group: GroupAudience;
  /** Told what came of it, to say it on the page. */
  onSaid: (text: string) => void;
}

/** Gives a group a course: the same dialog and call as on the course's page. */
export function GiveCourse({ group, onSaid }: GiveCourseProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const close = (): void => setOpen(false);
  return (
    <>
      <TouchButton variant="secondary" onClick={() => setOpen(true)}>
        {C.give}
      </TouchButton>
      {open ? (
        <AssignDialog
          group={group}
          onClose={close}
          onAssigned={({ picked }, created) => {
            close();
            onSaid(givenText(group.name, picked, created));
          }}
        />
      ) : null}
    </>
  );
}
