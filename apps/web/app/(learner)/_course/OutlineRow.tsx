'use client';

import { CheckIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MyItem } from '../../_api/my-outline';
import { VisuallyHidden } from '../../admin/_ui/parts';
import { durationText, ITEM_KIND_LABEL, percentOf } from '../_courses/course-row';
import { itemPath } from '../_ui/routes';
import { Aside, Name, Row, Tick } from './OutlineRow.styles';
import { Ring } from './Ring';
import { shareOf } from './use-course';

const MARK = 22;
const CHECK = 14;

/** The end of a line: how far it is once it is started, and what it is before that. */
function asideOf(item: MyItem): string | null {
  if (item.state === 'completed') {
    return null;
  }
  return item.state === 'in_progress' ? `${percentOf(shareOf(item))}%` : ITEM_KIND_LABEL[item.kind];
}

/** All of it for a screen reader, which sees no circle and no color. */
function factsOf(item: MyItem): string {
  const state = {
    not_started: null,
    in_progress: `In progress, ${percentOf(shareOf(item))}%`,
    completed: 'Done',
  }[item.state];
  return [ITEM_KIND_LABEL[item.kind], durationText(item.durationSeconds), state]
    .filter(Boolean)
    .join(' · ');
}

interface OutlineRowProps {
  item: MyItem;
  courseId: string;
  isCurrent: boolean;
}

/** One item of the list: done, open now, started or still to do. */
export function OutlineRow({ item, courseId, isCurrent }: OutlineRowProps): JSX.Element {
  const done = item.state === 'completed';
  const aside = asideOf(item);
  return (
    <li>
      <Row
        href={itemPath(courseId, item.id)}
        aria-current={isCurrent ? 'true' : undefined}
        data-done={done}
      >
        {done ? (
          <Tick aria-hidden="true">
            <CheckIcon size={CHECK} />
          </Tick>
        ) : (
          <Ring value={shareOf(item)} size={MARK} />
        )}
        <Name>{item.title}</Name> <VisuallyHidden>{factsOf(item)}</VisuallyHidden>
        {aside === null ? null : (
          <Aside aria-hidden="true" data-kind={item.state === 'not_started' || undefined}>
            {aside}
          </Aside>
        )}
      </Row>
    </li>
  );
}
