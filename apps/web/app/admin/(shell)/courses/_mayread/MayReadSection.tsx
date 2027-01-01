'use client';

import type { JSX } from 'react';
import { LinkCard } from '../_course/LinkCard';
import { mayReadPath } from '../_course/model';
import { CardWords } from '../_course/panel-styles';
import { EditLink } from '../_outline/details-styles';
import { CHANGE, MEMORY, TITLE, UNREAD } from './copy';
import { sharedText } from './fields';
import type { MayReadView } from './load';

export interface MayReadSectionProps {
  courseId: string;
  /** Nothing shows without it: the course is no coach or roleplay, or this person may not decide. */
  view: MayReadView | null | undefined;
}

/** One line on a coach's or roleplay's own page: what it may read about a learner. */
export function MayReadSection({ courseId, view }: MayReadSectionProps): JSX.Element | null {
  if (!view || view.kind === 'missing') {
    return null;
  }
  const change = (
    <EditLink href={mayReadPath(courseId)} aria-label={`${CHANGE} what it may read`}>
      {CHANGE}
    </EditLink>
  );
  return (
    <LinkCard
      title={TITLE}
      words={view.kind === 'item' ? sharedText(view.item.allowed) : UNREAD}
      change={change}
    >
      {view.kind === 'item' ? <CardWords>{MEMORY}</CardWords> : null}
    </LinkCard>
  );
}
