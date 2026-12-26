'use client';

import type { CourseEmails } from '@open-lms/contracts';
import { Notice, SectionCard, Switch } from '@open-lms/maker-ui';
import { useId, useRef, useState, type JSX } from 'react';
import { changeCourseEmailsAction } from './actions';
import type { CourseEmailsResult } from './change';
import { failureText, NOTE, PROBLEMS, TITLE, troubleOf, UNREADABLE } from './copy';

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

type State = ReturnType<typeof useSwitch>;

function Toggle({ isOn, turn, noteId }: State & { noteId: string }): JSX.Element {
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
  // What is on can be turned off, also while no email can go out.
  const isOffered = !current.problem || state.isOn;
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
