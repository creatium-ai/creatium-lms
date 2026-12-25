'use client';

import { ArrowRightIcon, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MyOutline } from '../../_api/my-outline';
import { ActionLink } from '../../admin/_ui/parts';
import { itemPath } from '../_ui/routes';
import { openNext } from './outline-model';

/** In place of the player of a lesson whose turn has not come, however the person got here. */
export function LockedLesson({
  outline,
  after,
}: {
  outline: MyOutline;
  after: string;
}): JSX.Element {
  const next = openNext(outline);
  return (
    <Notice
      tone="neutral"
      action={
        next ? (
          <ActionLink href={itemPath(outline.courseId, next.id)}>
            Go to {next.title}
            <ArrowRightIcon />
          </ActionLink>
        ) : undefined
      }
    >
      <b>This lesson is not open yet</b> <span>Opens after {after}.</span>
    </Notice>
  );
}
