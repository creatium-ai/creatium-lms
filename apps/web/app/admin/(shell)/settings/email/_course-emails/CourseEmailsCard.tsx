'use client';

import type { CourseEmails } from '@open-lms/contracts';
import { useRef, useState, type JSX } from 'react';
import { useFreshAfterLeaving } from '../../../../../_ui/useFreshAfterLeaving';
import { changeCourseEmailsAction, readCourseEmailsAction } from './actions';
import type { CourseEmailsResult } from './change';
import { failureText, NOT_KEPT, NOTE, TITLE, UNKNOWN } from './copy';
import { EmailsCard, UnreadableCard } from './EmailsCard';

/** What the switch is to show after a change, and what to say. `isOn` null: it cannot be told. */
async function outcomeOf(enabled: boolean): Promise<{ isOn: boolean | null; said: string | null }> {
  // A call that never left throws; it is as unknown as one that got no answer.
  const result = await changeCourseEmailsAction({ enabled }).catch((): CourseEmailsResult => ({
    kind: 'unreachable',
  }));
  if (result.kind === 'done') {
    return { isOn: result.emails.enabled, said: null };
  }
  // Neither says that nothing was saved: a gateway's own page reads as a failure.
  if (result.kind !== 'unreachable' && result.kind !== 'failed') {
    return { isOn: !enabled, said: failureText(result) };
  }
  const now = await readCourseEmailsAction().catch(() => null);
  if (now === null) {
    return { isOn: null, said: UNKNOWN };
  }
  if (now.enabled === enabled) {
    return { isOn: enabled, said: null };
  }
  return { isOn: now.enabled, said: result.kind === 'failed' ? failureText(result) : NOT_KEPT };
}

/** The switch saves at once. While that is on its way it shows what was asked for. */
function useSwitch(saved: boolean) {
  const [isOn, setIsOn] = useState(saved);
  const [isUnknown, setIsUnknown] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // Guard a second activation even before React renders the saving state.
  const sending = useRef(false);
  const leaveStale = useFreshAfterLeaving();

  const turn = async (enabled: boolean): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setIsSaving(true);
    setFailure(null);
    setIsOn(enabled);
    const outcome = await outcomeOf(enabled);
    setIsUnknown(outcome.isOn === null);
    if (outcome.isOn === null) {
      leaveStale();
    }
    setIsOn(outcome.isOn ?? enabled);
    setFailure(outcome.said);
    sending.current = false;
    setIsSaving(false);
  };
  return { isOn, isUnknown, isSaving, failure, turn };
}

function Card({ current }: { current: CourseEmails }): JSX.Element {
  const { isOn, isUnknown, isSaving, failure, turn } = useSwitch(current.enabled);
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
