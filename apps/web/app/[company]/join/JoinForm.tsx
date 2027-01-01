'use client';

import { JOIN_CODE_DIGITS, PEOPLE_LIMITS, type DomainJoinResponse } from '@open-lms/contracts';
import { Button, Notice, TextField } from '@open-lms/maker-ui';
import { useEffect, useRef, type ReactNode } from 'react';
import { useIsClient } from '../../_ui/useIsClient';
import { useTypedEarly } from '../../_ui/useTypedEarly';
import type { EntryBrand } from '../../admin/_entry/BrandName';
import { ENTRY_COPY as C } from '../../admin/_entry/copy';
import { EntryPage } from '../../admin/_entry/EntryPage';
import { Foot, FootLink } from '../../admin/_entry/entry-styles';
import { ToSignIn } from '../../invite/_ui/ToSignIn';
import { CODE, START } from '../../start/copy';
import { ERROR } from '../../start/problems';
import { Email as ChangeEmail } from '../../start/start-styles';
import { Code } from '../../start/steps';
import { useJoin, type JoinState } from './useJoin';

interface Props {
  company: string;
  brand: EntryBrand;
  signInPath: string;
}

const EXAMPLE = '0'.repeat(JOIN_CODE_DIGITS);

const FINISH = {
  created: ['You joined as a learner', 'We’ll take you to your courses.'],
  existing: [
    'Sign in',
    'You’re already in this LMS. If you can’t sign in, ask your admin for help.',
  ],
  invite: ['Use your invite', 'Open your invite email to join with the roles your admin chose.'],
  unavailable: ['You can’t join here', 'Ask your admin for help or try signing in.'],
} as const;

function wordsOf({ done, id, email, busy, changeEmail }: JoinState): readonly [string, ReactNode] {
  if (done) {
    return FINISH[done.outcome];
  }
  if (!id) {
    return [
      C.join,
      'Join as a learner. If you have an invite, use the link in that email instead.',
    ];
  }
  const address = email.trim();
  const lead = (
    <>
      If you can join, we’ll send a 10-digit code to{' '}
      <ChangeEmail
        type="button"
        aria-label={CODE.otherEmail(address)}
        disabled={!!busy}
        onClick={changeEmail}
      >
        {address}
      </ChangeEmail>
    </>
  );
  return [CODE.title, lead];
}

function Email({ form }: { form: JoinState }) {
  const input = useRef<HTMLInputElement>(null);
  useTypedEarly([{ input, value: form.email, keep: form.typeEmail }]);
  const ready = useIsClient();
  const error = form.email.includes('+') ? 'Use your work email without a plus tag.' : ERROR.email;
  return (
    <>
      <TextField
        ref={input}
        size="lg"
        label={START.email}
        placeholder={START.emailExample}
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        aria-required
        readOnly={!!form.busy}
        maxLength={PEOPLE_LIMITS.email}
        value={form.email}
        onChange={(event) => form.typeEmail(event.target.value)}
        error={form.problem === 'email' ? <span role="alert">{error}</span> : undefined}
      />
      <Button type="submit" size="lg" loading={!!form.busy} disabled={!ready}>
        {C.sendCode}
      </Button>
    </>
  );
}

function Fields({ form }: { form: JoinState }) {
  const card = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (form.problem) {
      card.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }
  }, [form.problem]);
  return (
    <form
      ref={card}
      method="post"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.run(form.id ? 'check' : 'send');
      }}
    >
      {form.id ? (
        <Code form={form} label="Join" example={EXAMPLE} sentAgain="Check your inbox." />
      ) : (
        <Email form={form} />
      )}
      {form.notice ? (
        <Notice role="alert" tone="warning">
          {form.notice}
        </Notice>
      ) : null}
    </form>
  );
}

function Finish({ done, company, signInPath }: Props & { done: DomainJoinResponse }) {
  if (done.outcome === 'invite' || done.outcome === 'unavailable') {
    return null;
  }
  return (
    <ToSignIn
      auto={done.outcome === 'created'}
      returnTo={`/${company}`}
      signInPath={signInPath}
      email={done.email}
      signInPass={done.signInPass}
      label={C.signIn}
    />
  );
}

export function JoinForm(props: Props) {
  const form = useJoin(props.company);
  const [title, lead] = wordsOf(form);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(title);
  useEffect(() => {
    if (shown.current !== title) {
      heading.current?.focus();
    }
    shown.current = title;
  }, [title]);
  const showLink = !form.done || ['invite', 'unavailable'].includes(form.done.outcome);
  return (
    <EntryPage brand={props.brand} label={title} title={title} lead={lead} heading={heading}>
      {form.done ? <Finish {...props} done={form.done} /> : <Fields form={form} />}
      {showLink ? (
        <Foot>
          <FootLink href={`/${props.company}`}>{C.signIn}</FootLink>
        </Foot>
      ) : null}
    </EntryPage>
  );
}
