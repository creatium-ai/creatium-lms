'use client';

import { AlertIcon, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ChangedMeanwhile } from '../(shell)/courses/_form/ChangedMeanwhile';
import { BroughtIntoView } from '../_ui/BroughtIntoView';
import type { Theirs } from './save-seen';

const NOT_READ = {};

interface SavedByOthersProps {
  /** What it is, as in "this group". */
  what: string;
  theirs: Theirs | null | undefined;
}

/** Someone else saved the same first. It stands by the button that decides. */
export function SavedByOthers({ what, theirs }: SavedByOthersProps): JSX.Element | null {
  return theirs === undefined ? null : (
    <BroughtIntoView message={theirs ?? NOT_READ}>
      <Notice role="alert" tone="warning" icon={<AlertIcon />}>
        <ChangedMeanwhile
          lead={`Someone else changed this ${what} meanwhile, so nothing was saved.`}
          theirs={theirs}
        />
      </Notice>
    </BroughtIntoView>
  );
}
