'use client';

import { styled } from '@mui/material/styles';
import { ArrowRightIcon, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MyOutline } from '../../_api/my-outline';
import { ActionLink } from '../../admin/_ui/parts';
import { useCalls } from './calls';
import { openNext, itemsOf } from './outline-model';

/** The link stands level with the two lines of words. */
const Message = styled(Notice)({ alignItems: 'center' });

/** A long name wraps, so its lines need room between them. One line stays as tall as the target. */
const GoLink = styled(ActionLink)({ lineHeight: 1.35 });

/** In place of the player of a lesson whose turn has not come, however the person got here. */
export function LockedLesson({
  outline,
  after,
  condition,
  alternatives,
}: {
  outline: MyOutline;
  after: string;
  condition?: string;
  alternatives?: string[];
}): JSX.Element {
  const { itemPath } = useCalls();
  const closed = alternatives?.length === 0;
  const next = closed
    ? undefined
    : (itemsOf(outline).find((item) => !item.opensAfter && alternatives?.includes(item.id)) ??
      openNext(outline));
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
      <b>{closed ? 'This lesson is closed' : 'This lesson is not open yet'}</b>
      <br />
      {closed ? condition : message(after, condition)}.
    </Message>
  );
}

function message(title: string, condition?: string) {
  return condition ? 'Opens when ' + condition : 'Opens after ' + title;
}
