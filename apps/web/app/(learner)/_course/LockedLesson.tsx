'use client';

import { styled } from '@mui/material/styles';
import { ArrowRightIcon, Button, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MyOutline } from '../../_api/my-outline';
import { ActionLink } from '../../admin/_ui/parts';
import { useCalls } from './calls';
import { OpeningDay } from '../../_ui/OpeningDay';
import { openNext, itemsOf } from './outline-model';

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

/** An open lesson that helps to open this one, or else the next to do. */
const wayOn = (outline: MyOutline, alternatives: readonly string[] = []) =>
  itemsOf(outline).find((item) => !item.opensAfter && alternatives.includes(item.id)) ??
  openNext(outline);

interface LockedLessonProps {
  outline: MyOutline;
  after: string;
  condition?: string;
  /** The lessons that can open it. None: it is closed for good, or until its own day. */
  alternatives?: string[];
  /** It waits for this moment: its own, or that of a lesson before it. */
  opensAt?: string;
  /** Only for someone who may open it before its turn. */
  onOpenAnyway?: () => void;
}

/** In place of the player of a lesson whose turn has not come, however the person got here. */
export function LockedLesson({
  outline,
  after,
  condition,
  alternatives,
  opensAt,
  onOpenAnyway,
}: LockedLessonProps): JSX.Element {
  const { itemPath } = useCalls();
  const isOwn = alternatives?.length === 0;
  const closed = isOwn && !opensAt;
  const next = closed ? undefined : wayOn(outline, alternatives);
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
    <Message tone="neutral" action={ways} data-closed>
      <b>{closed ? 'This lesson is closed' : 'This lesson is not open yet'}</b>
      <br />
      {opensAt ? <Day iso={opensAt} isOwn={isOwn} /> : reason(after, condition, closed)}.
    </Message>
  );
}

const Day = ({ iso, isOwn }: { iso: string; isOwn: boolean }): JSX.Element => (
  <>
    {isOwn ? 'Opens' : 'Opens after'} <OpeningDay iso={iso} />
  </>
);

function reason(title: string, condition: string | undefined, closed: boolean) {
  if (closed) {
    return condition;
  }
  return condition ? 'Opens when ' + condition : 'Opens after ' + title;
}
