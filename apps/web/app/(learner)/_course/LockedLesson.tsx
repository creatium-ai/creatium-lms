'use client';

import { styled } from '@mui/material/styles';
import { ArrowRightIcon, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MyOutline } from '../../_api/my-outline';
import { ActionLink } from '../../admin/_ui/parts';
import { itemPath } from '../_ui/routes';
import { openNext, itemsOf } from './outline-model';

/** The link stands level with the two lines of words. */
const Message = styled(Notice)({ alignItems: 'center' });

/** A long name wraps, so its lines need room between them. One line stays as tall as the target. */
const GoLink = styled(ActionLink)({ lineHeight: 1.35 });

/** In place of the player of a lesson whose turn has not come, however the person got here. */
export function LockedLesson({
  outline,
  after,
  alternatives,
}: {
  outline: MyOutline;
  after: string;
  alternatives?: string[];
}): JSX.Element {
  const next =
    itemsOf(outline).find((item) => !item.opensAfter && alternatives?.includes(item.id)) ??
    openNext(outline);
  return (
    <Message
      tone="neutral"
      action={
        next ? (
          <GoLink href={itemPath(outline.courseId, next.id)}>
            Go to {next.title}
            <ArrowRightIcon />
          </GoLink>
        ) : undefined
      }
    >
      <b>This lesson is not open yet</b>
      <br />
      {alternatives ? 'Opens when' : 'Opens after'} {after}.
    </Message>
  );
}
