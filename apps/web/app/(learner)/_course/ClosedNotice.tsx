import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { accessOf, accessWords } from '../_courses/access';

interface ClosedNoticeProps {
  endsAt?: string;
  ended?: boolean;
}

/** In place of a player: why nothing opens. */
export function ClosedNotice(course: ClosedNoticeProps): JSX.Element {
  const access = accessOf(course);
  return (
    <Notice tone="neutral">
      {access?.ended ? `${accessWords(access)}.` : 'This course is no longer available.'}
    </Notice>
  );
}
