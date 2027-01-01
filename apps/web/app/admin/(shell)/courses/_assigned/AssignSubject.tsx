'use client';

import type { JSX } from 'react';
import type { Audience } from '../_actions/assign';
import { CoursePicker } from './CoursePicker';
import type { Assign } from './useAssign';
import { WhoGets } from './WhoGets';

export type GroupAudience = Extract<Audience, { kind: 'group' }>;

/** The side the dialog was opened on. The other side is chosen in it. */
export type AssignSubject =
  { courseId: string; group?: never } | { group: GroupAudience; courseId?: never };

/** Picks the other side: who gets this course, or which course this group gets. */
export function Subject(props: { subject: AssignSubject; assign: Assign }): JSX.Element {
  const { subject, assign } = props;
  const { choice, saving, choose } = assign;
  if (subject.group === undefined) {
    return <WhoGets courseId={subject.courseId} assign={assign} />;
  }
  const { group } = subject;
  return (
    <CoursePicker
      distinguishTitles
      picked={choice === null ? null : { id: choice.courseId, title: choice.picked }}
      disabled={saving}
      onPick={({ id, title }) =>
        choose({ courseId: id, audience: group, includeBelow: true, picked: title })
      }
    />
  );
}
