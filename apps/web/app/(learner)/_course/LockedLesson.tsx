'use client';

import { styled } from '@mui/material/styles';
import { ArrowRightIcon, Button, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MyOutline } from '../../_api/my-outline';
import { ActionLink } from '../../admin/_ui/parts';
import { useCalls } from './calls';
import { openNext } from './outline-model';

/** The link stands level with the two lines of words. */
const Message = styled(Notice)({ alignItems: 'center' });

/** A long name wraps, so its lines need room between them. One line stays as tall as the target. */
const GoLink = styled(ActionLink)({ lineHeight: 1.35 });

/** Under each other where both do not fit beside the words. */
const Ways = styled('span')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: `${theme.maker.space.xs}px ${theme.maker.space.md}px`,
}));

/** In place of the player of a lesson whose turn has not come, however the person got here. */
export function LockedLesson({
  outline,
  after,
  onOpenAnyway,
}: {
  outline: MyOutline;
  after: string;
  /** Only for someone who may open it before its turn. */
  onOpenAnyway?: () => void;
}): JSX.Element {
  const { itemPath } = useCalls();
  const next = openNext(outline);
  const go = next ? (
    <GoLink href={itemPath(outline.courseId, next.id)}>
      Go to {next.title}
      <ArrowRightIcon />
    </GoLink>
  ) : undefined;
  const ways = onOpenAnyway ? (
    <Ways>
      {go}
      <Button variant="secondary" size="lg" onClick={onOpenAnyway}>
        Open it anyway
      </Button>
    </Ways>
  ) : (
    go
  );
  return (
    <Message tone="neutral" action={ways}>
      <b>This lesson is not open yet</b>
      <br />
      Opens after {after}.
    </Message>
  );
}
