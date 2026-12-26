'use client';

import type { CourseEmails } from '@open-lms/contracts';
import { Notice, SectionCard, Switch } from '@open-lms/maker-ui';
import { useId, useRef, useState, type JSX } from 'react';
import { useFreshAfterLeaving } from '../../../../../_ui/useFreshAfterLeaving';
import { changeCourseEmailsAction, readCourseEmailsAction } from './actions';
import type { CourseEmailsResult } from './change';
import {
  failureText,
  NOT_KEPT,
  NOTE,
  PROBLEMS,
  TITLE,
  troubleOf,
  UNKNOWN,
  UNREADABLE,
} from './copy';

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
  const sending = useRef(false);
  const leaveStale = useFreshAfterLeaving();

  const turn = async (enabled: boolean): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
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
  };
  return { isOn, isUnknown, failure, turn };
}

type State = ReturnType<typeof useSwitch>;

function Toggle({
  isOn,
  turn,
  noteId,
}: Pick<State, 'isOn' | 'turn'> & { noteId: string }): JSX.Element {
  return (
    <Switch
      aria-label={TITLE}
      aria-describedby={noteId}
      checked={isOn}
      onChange={(on) => void turn(on)}
    />
  );
}

/** What the admin has to know, or nothing: an empty card body would leave a gap. */
function said(current: CourseEmails, failure: string | null) {
  if (failure) {
    return (
      <Notice tone="warning" role="alert">
        {failure}
      </Notice>
    );
  }
  if (current.problem) {
    return <Notice>{PROBLEMS[current.problem]}</Notice>;
  }
  const trouble = troubleOf(current);
  return trouble ? <Notice tone="warning">{trouble}</Notice> : null;
}

function Card({ current }: { current: CourseEmails }): JSX.Element {
  const state = useSwitch(current.enabled);
  const noteId = useId();
  // What is on can be turned off, also while no email can go out. A switch shows nothing unknown.
  const isOffered = !state.isUnknown && (!current.problem || state.isOn);
  return (
    <SectionCard
      title={TITLE}
      description={<span id={noteId}>{NOTE}</span>}
      actions={isOffered ? <Toggle {...state} noteId={noteId} /> : undefined}
    >
      {said(current, state.failure)}
    </SectionCard>
  );
}

/** Whether learners get an email about a new course. Null when that could not be read. */
export const CourseEmailsCard = ({ current }: { current: CourseEmails | null }): JSX.Element =>
  current ? (
    <Card current={current} />
  ) : (
    <SectionCard title={TITLE}>
      <Notice tone="warning">{UNREADABLE}</Notice>
    </SectionCard>
  );
