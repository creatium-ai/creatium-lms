'use client';

import { useRef, useState, type JSX } from 'react';
import type { SentInvites } from '../(shell)/people/_actions/invites';
import * as W from '../(shell)/people/_copy/invites';
import { InviteResults } from '../(shell)/people/_invite/InviteResults';
import { EMAIL_LIMIT } from '../(shell)/people/_invite/parse-emails';
import { needsAccount, rowOf, type ResultRow } from '../(shell)/people/_invite/result-rows';
import { inviteTeamAction, type SentToTeam, type TeamResult } from './actions';
import { COPY, PEOPLE as C } from './copy';
import { EmailChips } from './EmailChips';
import { PHOTOS } from './picture';
import * as S from './setup-styles';
import { SidePhoto } from './SidePhoto';
import { StepFrame, type StepBase } from './StepFrame';
import { useEmails } from './useEmails';
import type { Finish } from './useFinish';
import { useTypedEmails, type TypedEmail } from './useTypedEmails';

const LOST = { kind: 'lost' } as const;
type Refused = Exclude<TeamResult, SentInvites> | typeof LOST;

// The words of the People page send the reader to its list, which setup does not have.
const REFUSED: typeof W.SEND_REFUSED = { ...W.SEND_REFUSED, unreachable: C.unclear };

function wordsFor(result: Refused): string {
  switch (result.kind) {
    case 'lost':
      return REFUSED.unreachable;
    case 'other_company':
      return COPY.refused;
    case 'company_limit':
      return result.message;
    case 'invalid':
      return W.FIELD_COPY.emails;
    default:
      return result.reason === 'not_allowed'
        ? C.refused
        : W.withReference(REFUSED[result.reason], result.requestId);
  }
}

function wrongWith(emails: readonly TypedEmail[]): string | null {
  const bad = emails.find((one) => !one.ok);
  if (bad) {
    return C.bad(bad.text);
  }
  if (emails.length === 0) {
    return W.NO_EMAILS;
  }
  return emails.length > EMAIL_LIMIT ? W.tooManyCopy(emails.length - EMAIL_LIMIT) : null;
}

/** Whether there is anything left for the admin to do, such as a link to pass on. */
const isSettled = ({ results, makesAccounts }: SentInvites): boolean =>
  !needsAccount(results, makesAccounts) &&
  results.map(rowOf).every(({ status }) => status === 'sent' || status === 'member');

/**
 * Who is to be invited, then who was. Kept while setup is open: a link is shown once, and may not
 * be copied yet.
 */
export function useInvited(owner: string) {
  const typed = useTypedEmails(owner);
  const [sent, setSent] = useState<SentToTeam | null>(null);
  const [rows, setRows] = useState<ResultRow[]>([]);
  const keep = (result: SentToTeam) => {
    setSent(result);
    setRows(result.results.map(rowOf));
    typed.forget();
  };
  return { typed, sent, rows, setRows, keep };
}

type Invited = ReturnType<typeof useInvited>;

interface Course {
  id: string;
  title: string;
}

interface Sending {
  organisationId: string;
  invited: Invited;
  course: Course | null;
  onSettled: () => void;
}

function useSend({ organisationId, invited, course, onSettled }: Sending) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const send = async (emails: readonly TypedEmail[]) => {
    const wrong = wrongWith(emails);
    setProblem(wrong);
    if (wrong !== null || busy) {
      return;
    }
    setBusy(true);
    const body = { emails: emails.map(({ text }) => text), role: null, unitId: null };
    const result = await inviteTeamAction(organisationId, body, course?.id).catch(() => LOST);
    setBusy(false);
    if (result.kind !== 'sent') {
      setProblem(wordsFor(result));
      return;
    }
    // Kept also when all is well: if setup then cannot be finished, nobody is invited twice.
    invited.keep(result);
    if (isSettled(result)) {
      onSettled();
    }
  };
  return { busy, problem, forget: () => setProblem(null), send };
}

export interface PeopleStepProps extends Omit<StepBase, 'onSkip' | 'onNext'> {
  organisationId: string;
  invited: Invited;
  /** What everyone invited here gets besides. */
  course: Course | null;
  mailReady: boolean;
  /** Saves that setup is done, then goes on. */
  finish: Finish;
}

function aboutCourse(course: Course | null, sent: SentToTeam | null): string[] {
  if (course === null) {
    return [];
  }
  if (sent === null) {
    return [C.course(course.title), C.forGood];
  }
  // Another course may have been picked after the invites went out. That one was given to nobody.
  const isGiven = sent.course?.id === course.id && sent.course.left.length === 0;
  return isGiven ? [C.course(course.title)] : [];
}

/** The last step. Skip finishes setup as well as Send does. */
export function PeopleStep(props: PeopleStepProps): JSX.Element {
  const { organisationId, invited, course, mailReady, finish, ...frame } = props;
  const { sent, rows, setRows } = invited;
  const onNext = () => void finish.run();
  const results = useRef<HTMLHeadingElement>(null);
  const { busy, problem, forget, send } = useSend({
    organisationId,
    invited,
    course,
    onSettled: onNext,
  });
  const list = useEmails(invited.typed, forget);
  const submit = () => (sent ? onNext() : void send(list.take(list.draft)));
  return (
    <StepFrame
      {...frame}
      onSkip={onNext}
      step="people"
      title={C.title}
      lead={[mailReady ? C.lead : C.noMail, ...aboutCourse(course, sent)].join(' ')}
      next={sent ? COPY.continue : C.send}
      busy={busy || finish.busy}
      busyLabel={finish.busy ? COPY.saving : C.sending}
      problem={problem ?? finish.problem}
      onSubmit={submit}
      side={<SidePhoto photo={PHOTOS.people} short />}
    >
      <S.Gap>
        {sent ? (
          <InviteResults sent={sent} rows={rows} setRows={setRows} heading={results} />
        ) : (
          <EmailChips list={list} disabled={busy} told={problem !== null} />
        )}
      </S.Gap>
    </StepFrame>
  );
}
