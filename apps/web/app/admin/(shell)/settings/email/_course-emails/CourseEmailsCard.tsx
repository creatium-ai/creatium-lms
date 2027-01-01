'use client';

import type { CourseEmails } from '@open-lms/contracts';
import type { JSX } from 'react';
import { outcomeOf, useSwitch } from '../../_switch/use-switch';
import { changeCourseEmailsAction, readCourseEmailsAction } from './actions';
import { NOT_KEPT, NOTE, TITLE, UNKNOWN } from './copy';
import { EmailsCard, UnreadableCard } from './EmailsCard';

const turnEmails = (enabled: boolean) =>
  outcomeOf(enabled, {
    change: async (on) => {
      const result = await changeCourseEmailsAction({ enabled: on });
      return result.kind === 'done' ? { kind: 'done', isOn: result.emails.enabled } : result;
    },
    read: async () => (await readCourseEmailsAction())?.enabled ?? null,
    notKept: NOT_KEPT,
    unknown: UNKNOWN,
  });

function Card({ current }: { current: CourseEmails }): JSX.Element {
  const { isOn, isUnknown, isSaving, failure, turn } = useSwitch(current.enabled, turnEmails);
  return (
    <EmailsCard
      title={TITLE}
      note={NOTE}
      current={current}
      isOn={isOn}
      isUnknown={isUnknown}
      isSaving={isSaving}
      onTurn={(on) => void turn(on)}
      failure={failure}
    />
  );
}

/** Whether learners get an email about a new course. Null when that could not be read. */
export const CourseEmailsCard = ({ current }: { current: CourseEmails | null }): JSX.Element =>
  current ? <Card current={current} /> : <UnreadableCard title={TITLE} />;
