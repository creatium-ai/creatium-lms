'use client';

import { Button, Notice, Spinner } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Actions, Panel } from './CourseView.styles';

interface NotOpenProps {
  what: 'page' | 'file' | 'session' | 'collection' | 'assignment' | 'poll' | 'lesson';
  failed: boolean;
  again: () => void;
}

/** In the place of a lesson that opens by itself, until it is there. */
export function NotOpen({ what, failed, again }: NotOpenProps): JSX.Element {
  return (
    <Panel>
      {failed ? (
        <>
          <Notice tone="warning">The {what} could not be opened.</Notice>
          <Actions>
            <Button onClick={again}>Try again</Button>
          </Actions>
        </>
      ) : (
        <Spinner label={`Opening the ${what}`} />
      )}
    </Panel>
  );
}
