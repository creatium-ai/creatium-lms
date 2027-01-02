'use client';

import { Button, Notice, TextField } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, type JSX, type ReactNode, type SubmitEvent } from 'react';
import { useIsClient } from '../_ui/useIsClient';
import { useTypedEarly } from '../_ui/useTypedEarly';
import type { EntryBrand } from '../admin/_entry/BrandName';
import { EntryPage } from '../admin/_entry/EntryPage';
import { FootLink } from '../admin/_entry/entry-styles';
import { CODE } from '../start/copy';
import { ERROR, waitFor } from '../start/problems';
import { Email, Foot } from '../start/start-styles';
import { Code } from '../start/steps';
import { useBack } from '../start/useBack';
import { JOIN, WAITING } from './copy';
import { useJoin, type JoinForm } from './useJoin';

export interface JoinCompanyProps {
  /** The company's address. */
  company: string;
  brand: EntryBrand;
}

function Address({ form, company }: { form: JoinForm; company: string }): JSX.Element {
  const input = useRef<HTMLInputElement>(null);
  const { email } = form;
  useTypedEarly([{ input, value: email, keep: (typed) => form.update({ email: typed }) }]);
  // Before the page's scripts run, a press would only load the page again.
  const isReady = useIsClient();
  const busy = form.busy !== undefined;
  return (
    <>
      <TextField
        ref={input}
        label={JOIN.email}
        placeholder={JOIN.emailExample}
        size="lg"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        aria-required
        readOnly={busy}
        value={email}
        onChange={(event) => form.update({ email: event.target.value })}
        error={form.problem === 'email' ? <span role="alert">{ERROR.email}</span> : undefined}
      />
      <Button type="submit" size="lg" loading={busy} disabled={!isReady}>
        {JOIN.continue}
      </Button>
      <Foot>
        <span>
          {JOIN.account} <FootLink href={`/${company}`}>{JOIN.signIn}</FootLink>
        </span>
      </Foot>
    </>
  );
}

/** What is wrong with no field of the form. */
function trouble({ full, problem, waitMinutes }: JoinForm): string | null {
  if (full) {
    return JOIN.full;
  }
  if (problem === 'wait') {
    return waitFor(waitMinutes);
  }
  return problem === 'unavailable' ? ERROR.unavailable : null;
}

const sentTo = (form: JoinForm): ReactNode => {
  const email = form.email.trim();
  return (
    <>
      {JOIN.sent}{' '}
      <Email
        type="button"
        aria-label={CODE.otherEmail(email)}
        disabled={form.busy !== undefined}
        onClick={form.changeEmail}
      >
        {email}
      </Email>
      <br />
      {JOIN.noCode}
    </>
  );
};

function wordsOf(form: JoinForm): { title: string; lead: ReactNode } {
  if (form.waiting) {
    return WAITING;
  }
  return form.id ? { title: CODE.title, lead: sentTo(form) } : JOIN;
}

/** Each new screen is read from its heading; a problem takes the person to its field. */
function useFocus({ problem, busy }: JoinForm, title: string) {
  const heading = useRef<HTMLHeadingElement>(null);
  const card = useRef<HTMLFormElement>(null);
  const shown = useRef(title);
  useEffect(() => {
    if (shown.current !== title) {
      heading.current?.focus();
    }
    shown.current = title;
    if (problem && !busy) {
      card.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }
  }, [title, problem, busy]);
  return { heading, card };
}

/** For somebody with a work address of the company: the address, the code, and then their own link. */
export function JoinCompany({ company, brand }: JoinCompanyProps): JSX.Element {
  const router = useRouter();
  const form = useJoin(company);
  const { id, token, waiting, busy, run } = form;
  const { title, lead } = wordsOf(form);
  const { heading, card } = useFocus(form, title);
  const later = id ? 'later' : 'first';
  useBack(waiting ? 'done' : later, busy !== undefined, form.changeEmail);
  useEffect(() => {
    if (token) {
      // The same page as from an invite: a password if wanted, or sign in with an account they have.
      router.replace(`/${company}/invite/${encodeURIComponent(token)}`);
    }
  }, [token, company, router]);
  const submit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void run(id ? 'check' : 'send');
  };
  const wrong = trouble(form);
  return (
    <EntryPage brand={brand} label={title} title={title} lead={lead} heading={heading}>
      {waiting ? null : (
        <form ref={card} method="post" noValidate onSubmit={submit}>
          {id ? <Code form={form} letters /> : <Address form={form} company={company} />}
          {wrong ? (
            <Notice tone="warning" role="alert">
              {wrong}
            </Notice>
          ) : null}
        </form>
      )}
    </EntryPage>
  );
}
