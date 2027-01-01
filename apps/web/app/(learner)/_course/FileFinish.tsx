'use client';

import { Button, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useFinish } from './LinkPlayer';
import type { LivePlayable } from './use-course';

interface FinishProps {
  live: LivePlayable;
  /** Something else is to be done first. */
  quiet?: boolean;
}

/** For a lesson that is not done yet: the learner says that it is. */
export function FileFinish({ live, quiet = false }: FinishProps): JSX.Element {
  const finish = useFinish(live);
  return (
    <>
      {live.course.state === 'in_progress' ? (
        <Button
          size="lg"
          variant={quiet ? 'secondary' : 'primary'}
          loading={finish.status === 'pending'}
          onClick={finish.run}
        >
          I have finished
        </Button>
      ) : null}
      {finish.status === 'failed' ? (
        <Notice tone="warning">That did not save. Try again.</Notice>
      ) : null}
    </>
  );
}
