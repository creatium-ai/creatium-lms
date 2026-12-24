'use client';

import { useRef, useState, type JSX } from 'react';
import { invitePeopleAction } from '../(shell)/people/_actions/invite-actions';
import type { SendResult, SentInvites } from '../(shell)/people/_actions/invites';
import * as W from '../(shell)/people/_copy/invites';
import { InviteResults } from '../(shell)/people/_invite/InviteResults';
import { EMAIL_LIMIT } from '../(shell)/people/_invite/parse-emails';
import { needsAccount, rowOf, type ResultRow } from '../(shell)/people/_invite/result-rows';
import { COPY, PEOPLE as C } from './copy';
import { EmailChips } from './EmailChips';
import { PHOTOS } from './picture';
import * as S from './setup-styles';
import { SidePhoto } from './SidePhoto';
import { StepFrame, type StepBase } from './StepFrame';
import { useEmails, type TypedEmail } from './useEmails';
import type { Finish } from './useFinish';

const LOST = { kind: 'lost' } as const;
type Refused = Exclude<SendResult, SentInvites> | typeof LOST;

function wordsFor(result: Refused): string {
  switch (result.kind) {
    case 'lost':
      return W.NOT_SENT;
    case 'company_limit':
      return result.message;
    case 'invalid':
      return W.FIELD_COPY.emails;
    default:
      return result.reason === 'not_allowed'
        ? C.refused
        : W.withReference(W.SEND_REFUSED[result.reason], result.requestId);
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

function useSend(onSettled: () => void) {
  const [sent, setSent] = useState<SentInvites | null>(null);
  const [rows, setRows] = useState<ResultRow[]>([]);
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
    const result = await invitePeopleAction(body).catch(() => LOST);
    setBusy(false);
    if (result.kind !== 'sent') {
      setProblem(wordsFor(result));
      return;
    }
    // Kept also when all is well: if setup then cannot be finished, nobody is invited twice.
    setSent(result);
    setRows(result.results.map(rowOf));
    if (isSettled(result)) {
      onSettled();
    }
  };
  return { sent, rows, setRows, busy, problem, forget: () => setProblem(null), send };
}

export interface PeopleStepProps extends Omit<StepBase, 'onSkip' | 'onNext'> {
  mailReady: boolean;
  /** Saves that setup is done, then goes on. */
  finish: Finish;
}

/** The last step. Skip finishes setup as well as Send does. */
export function PeopleStep(props: PeopleStepProps): JSX.Element {
  const { mailReady, finish, ...frame } = props;
  const onNext = () => void finish.run();
  const results = useRef<HTMLHeadingElement>(null);
  const { sent, rows, setRows, busy, problem, forget, send } = useSend(onNext);
  const list = useEmails(forget);
  const submit = () => (sent ? onNext() : void send(list.take(list.draft)));
  return (
    <StepFrame
      {...frame}
      onSkip={onNext}
      step="people"
      title={C.title}
      lead={mailReady ? C.lead : C.noMail}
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
