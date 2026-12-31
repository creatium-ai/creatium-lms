'use client';

import { styled } from '@mui/material/styles';
import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MyItem } from '../../_api/my-outline';
import { coursePath } from '../../admin/(shell)/courses/_course/model';
import { ActionLink } from '../../admin/_ui/parts';
import { previewItemPath } from './paths';
import { NOTHING_SAVED, TO_THE_COURSE } from './words';

/** Its one line of words is level with the ways beside it, also in a look that keeps it narrow. */
const Level = styled(Notice)({ alignItems: 'center', minWidth: 'min(100%, 560px)' });
const Ways = styled('span')({ display: 'flex', flexWrap: 'wrap', gap: '0 16px' });

interface PreviewNoteProps {
  courseId: string;
  text?: string;
  /** A lesson that waits for this one: nothing else on the page leads there. */
  waiting?: Pick<MyItem, 'id' | 'title'>;
}

/** Says on every page of the preview what it is, and leads back to the course. */
export function PreviewNote(props: PreviewNoteProps): JSX.Element {
  const { courseId, text = NOTHING_SAVED, waiting } = props;
  const ways = (
    <Ways>
      {waiting ? (
        <ActionLink href={previewItemPath(courseId, waiting.id)}>
          Skip to {waiting.title}
        </ActionLink>
      ) : null}
      <ActionLink href={coursePath(courseId)}>{TO_THE_COURSE}</ActionLink>
    </Ways>
  );
  return (
    <Level tone="info" action={ways}>
      {text}
    </Level>
  );
}
