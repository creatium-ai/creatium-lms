import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MyOutline } from '../../_api/my-outline';
import type { Place } from './outline-model';

/** Said at a lesson that came to a course its learner had finished. */
export function StillCompleted({
  outline,
  place,
}: {
  outline: MyOutline;
  place: Place;
}): JSX.Element | null {
  const isFinished = outline.state === 'completed' && !outline.completedByHand;
  return isFinished && !place.item.optional && place.item.state !== 'completed' ? (
    <Notice tone="info">Even if you skip this lesson, your course stays completed.</Notice>
  ) : null;
}
