'use client';

import type { MoodleLeftOut } from '@open-lms/contracts';
import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { ImportedMoodleCourse } from '../../../../_api/course-file-answer';
import { leftOutText, moreLeftOut, WHY } from '../_copy/moodle';
import { Reason, Reasons } from '../_package/styles';

const ORDER = Object.keys(WHY) as MoodleLeftOut['why'][];

/** What of the backup is not in the course, by why, so that someone can add it again. */
export function LeftOut({ count, first }: ImportedMoodleCourse['leftOut']): JSX.Element | null {
  if (count === 0) {
    return null;
  }
  const groups = ORDER.map((why) => ({ why, all: first.filter((one) => one.why === why) }));
  return (
    <Notice tone="warning">
      {groups
        .filter(({ all }) => all.length > 0)
        .map(({ why, all }) => (
          <div key={why}>
            <Reason>{WHY[why]}</Reason>
            <Reasons>
              {all.map((one, at) => (
                // Two can have one name, and their order never changes.
                <li key={at}>{leftOutText(one)}</li>
              ))}
            </Reasons>
          </div>
        ))}
      {count > first.length ? <Reason>{moreLeftOut(count - first.length)}</Reason> : null}
    </Notice>
  );
}
