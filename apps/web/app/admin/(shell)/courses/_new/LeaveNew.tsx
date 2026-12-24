'use client';

import { Button, CloseIcon, ConfirmDialog } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { COURSES_PATH } from '../_list/list-state';
import { Exit } from './frame-styles';
import { NEW_COPY as C } from './new-copy';

export interface Leaving {
  touched: boolean;
  /** Set once the course is in the list, from a save that did not get to its end. */
  courseId: string | null;
  /** Clears what the tab kept of this course. */
  forget: () => void;
}

interface LeaveNewProps extends Leaving {
  /** Drawn as the cross in the corner instead of a button. */
  corner?: boolean;
  disabled?: boolean;
}

/** Leaves the new course, after a question when that would lose something. */
export function LeaveNew(props: LeaveNewProps): JSX.Element {
  const { touched, courseId, forget, corner = false, disabled = false } = props;
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const leave = () => {
    forget();
    router.push(COURSES_PATH);
  };
  const ask = touched ? () => setAsking(true) : leave;
  return (
    <>
      {corner ? (
        <Exit type="button" aria-label={C.close} disabled={disabled} onClick={ask}>
          <CloseIcon size={18} />
        </Exit>
      ) : (
        <Button size="lg" variant="secondary" onClick={ask}>
          {C.cancel}
        </Button>
      )}
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        onConfirm={leave}
        title={C.leaveTitle}
        message={courseId === null ? C.leaveBody : C.leaveMadeBody}
        confirmLabel={C.leave}
        cancelLabel={C.stay}
      />
    </>
  );
}
