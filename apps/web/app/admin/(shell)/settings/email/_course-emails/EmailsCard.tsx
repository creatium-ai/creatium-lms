'use client';

import type { CourseEmails } from '@open-lms/contracts';
import { Notice, SectionCard, Switch } from '@open-lms/maker-ui';
import { useId, type JSX, type ReactNode } from 'react';
import { PROBLEMS, troubleOf, UNREADABLE } from './copy';

interface EmailsCardProps {
  title: string;
  note: string;
  /** Whether emails can go out. Left out for a switch that is not about email. */
  current?: Pick<CourseEmails, 'problem' | 'notSent' | 'unsure'>;
  isOn: boolean;
  /** Whether they are on cannot be told, because an answer was lost. */
  isUnknown: boolean;
  isSaving?: boolean;
  onTurn: (on: boolean) => void;
  /** Why the last change was not saved. */
  failure: string | null;
  /** What more can be chosen while they are on. */
  children?: ReactNode;
}

type Said = Pick<EmailsCardProps, 'current' | 'failure'>;

/** What the admin has to know, or nothing: an empty card body would leave a gap. */
function said({ current, failure }: Said) {
  if (failure) {
    return (
      <Notice tone="warning" role="alert">
        {failure}
      </Notice>
    );
  }
  if (!current) {
    return null;
  }
  if (current.problem) {
    return <Notice>{PROBLEMS[current.problem]}</Notice>;
  }
  const trouble = troubleOf(current);
  return trouble ? <Notice tone="warning">{trouble}</Notice> : null;
}

type Offered = Pick<EmailsCardProps, 'current' | 'isOn' | 'isUnknown' | 'isSaving'>;

/** Even without email delivery, keep the switch focused until turning it off is confirmed. */
const isOffered = ({ current, isOn, isUnknown, isSaving }: Offered) =>
  !isUnknown && (!current?.problem || isOn || isSaving);

/** One kind of emails to learners, or another setting of the company, with its switch. */
export function EmailsCard(props: EmailsCardProps): JSX.Element {
  const { title, note, isOn, isUnknown, isSaving, onTurn, children } = props;
  const noteId = useId();
  return (
    <SectionCard
      title={title}
      description={
        <span id={noteId}>
          <strong aria-live="polite">{isSaving ? 'Saving… ' : null}</strong>
          {note}
        </span>
      }
      actions={
        isOffered(props) ? (
          <Switch
            aria-label={title}
            aria-describedby={noteId}
            aria-disabled={isSaving || undefined}
            checked={isOn}
            onChange={isSaving ? undefined : onTurn}
          />
        ) : undefined
      }
    >
      {said(props)}
      {isOn && !isUnknown ? children : null}
    </SectionCard>
  );
}

export const UnreadableCard = ({ title }: Pick<EmailsCardProps, 'title'>): JSX.Element => (
  <SectionCard title={title}>
    <Notice tone="warning">{UNREADABLE}</Notice>
  </SectionCard>
);
