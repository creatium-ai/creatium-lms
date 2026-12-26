'use client';

import type { CourseEmails } from '@open-lms/contracts';
import { useRef, useState, type JSX } from 'react';
import { changeCourseEmailsAction } from './actions';
import type { CourseEmailsResult } from './change';
import { failureText, NOTE, TITLE } from './copy';
import { EmailsCard, UnreadableCard } from './EmailsCard';

/** The switch saves at once. While that is on its way it shows what was asked for. */
function useSwitch(saved: boolean) {
  const [isOn, setIsOn] = useState(saved);
  const [failure, setFailure] = useState<string | null>(null);
  const sending = useRef(false);

  const turn = async (enabled: boolean): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setFailure(null);
    setIsOn(enabled);
    // A call that never left throws; the person needs the same words as for no answer.
    const result = await changeCourseEmailsAction({ enabled }).catch((): CourseEmailsResult => ({
      kind: 'unreachable',
    }));
    setIsOn(result.kind === 'done' ? result.emails.enabled : !enabled);
    setFailure(result.kind === 'done' ? null : failureText(result));
    sending.current = false;
  };
  return { isOn, failure, turn };
}

function Card({ current }: { current: CourseEmails }): JSX.Element {
  const { isOn, failure, turn } = useSwitch(current.enabled);
  return (
    <EmailsCard
      title={TITLE}
      note={NOTE}
      current={current}
      isOn={isOn}
      onTurn={(on) => void turn(on)}
      failure={failure}
    />
  );
}

/** Whether learners get an email about a new course. Null when that could not be read. */
export const CourseEmailsCard = ({ current }: { current: CourseEmails | null }): JSX.Element =>
  current ? <Card current={current} /> : <UnreadableCard title={TITLE} />;
