'use client';

import { InvitePasswordBody } from '@open-lms/contracts';
import { Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX, type ReactNode, type RefObject } from 'react';
import { WANTED_LMS_PATH } from '../_lms/paths';
import type { EntryBrand } from '../admin/_entry/BrandName';
import { EntryPage } from '../admin/_entry/EntryPage';
import { GoogleForm, type Offered } from '../admin/_entry/GoogleWay';
import { ADMIN_HOME } from '../admin/_menu/menu';
import { ToSignIn } from '../invite/_ui/ToSignIn';
import { CODE, COMPANY_ONLY, PASSWORD, START } from './copy';
import { ERROR, waitFor, type Problem } from './problems';
import { Email } from './start-styles';
import { Code, Details, GOOGLE_FORM, Password } from './steps';
import { useBack } from './useBack';
import { useSignUp, type Proven, type SignUpForm } from './useSignUp';

export interface StartFormProps extends Offered {
  brand: EntryBrand;
  origin: string;
  signInPath: string;
  /**
   * Nobody could sign in with an emailed code here, so the password cannot be skipped. Left out
   * where a page drawn again could not find out: the first answer holds.
   */
  passwordRequired?: boolean;
  /** Back from Google with a proven address: only the company is asked. */
  proven?: Proven;
}

/** Each new screen is read from its heading; a problem takes the person to its field. */
function useFocus(form: SignUpForm, screen: string) {
  const heading = useRef<HTMLHeadingElement>(null);
  const card = useRef<HTMLFormElement>(null);
  const shown = useRef(screen);
  const { problem, busy } = form;
  useEffect(() => {
    if (shown.current !== screen) {
      heading.current?.focus();
    }
    shown.current = screen;
    if (problem && !busy) {
      card.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }
  }, [screen, problem, busy]);
  return { heading, card };
}

interface Words {
  title: string;
  lead: ReactNode;
}

function wordsOf(form: SignUpForm, required: boolean, companyOnly: boolean): Words {
  if (form.created) {
    return { title: PASSWORD.done, lead: form.created.existing ? PASSWORD.existing : '' };
  }
  if (form.step === 'code') {
    const email = form.email.trim();
    const lead = (
      <>
        {CODE.sent}{' '}
        <Email
          type="button"
          aria-label={CODE.otherEmail(email)}
          disabled={form.busy !== undefined}
          onClick={form.changeEmail}
        >
          {email}
        </Email>
      </>
    );
    return { title: CODE.title, lead };
  }
  if (companyOnly) {
    return { title: COMPANY_ONLY.title, lead: form.email };
  }
  return form.step === 'password'
    ? { title: PASSWORD.title, lead: required ? '' : PASSWORD.optional }
    : START;
}

function submit(form: SignUpForm, companyOnly: boolean): void {
  if (companyOnly) {
    void form.run('google');
  } else if (form.step === 'details') {
    void form.run('send');
  } else if (form.step === 'code') {
    void form.run('check');
  } else if (InvitePasswordBody.shape.password.safeParse(form.password).success) {
    void form.run('confirm');
  } else {
    form.update({ problem: 'short' });
  }
}

interface FormProps extends Pick<StartFormProps, 'origin' | 'google'> {
  passwordRequired: boolean;
  companyOnly: boolean;
  form: SignUpForm;
  card: RefObject<HTMLFormElement | null>;
}

const GENERAL: ReadonlySet<Problem | undefined> = new Set([
  'wait',
  'full',
  'unavailable',
  'google',
]);

function CurrentForm(props: FormProps): JSX.Element {
  const { form, card, origin, passwordRequired, companyOnly, google } = props;
  const { step, problem } = form;
  return (
    // No named fields. Even before hydration a native form submission cannot send the password.
    <form
      ref={card}
      method="post"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit(form, companyOnly);
      }}
    >
      {step === 'details' ? <Details {...{ form, origin, companyOnly, google }} /> : null}
      {step === 'code' ? <Code form={form} /> : null}
      {step === 'password' ? <Password form={form} required={passwordRequired} /> : null}
      {problem && GENERAL.has(problem) ? (
        <Notice tone="warning" role="alert">
          {problem === 'wait' ? waitFor(form.waitMinutes) : ERROR[problem]}
        </Notice>
      ) : null}
    </form>
  );
}

/** Three short screens: the company, the code from the email, and a password if wanted. */
export function StartForm(props: StartFormProps): JSX.Element {
  const { brand, signInPath, proven, google } = props;
  const [passwordRequired] = useState(props.passwordRequired ?? false);
  // Held too: the page drawn again after the company was made has nothing from Google any more.
  const [companyOnly] = useState(proven !== undefined);
  const form = useSignUp(proven);
  const { heading, card } = useFocus(form, form.created ? 'created' : form.step);
  const later = form.step === 'details' ? 'first' : 'later';
  useBack(form.created ? 'done' : later, form.busy !== undefined, form.changeEmail);
  const { title, lead } = wordsOf(form, passwordRequired, companyOnly);
  return (
    <EntryPage brand={brand} label={title} title={title} lead={lead} heading={heading}>
      {form.created ? (
        <ToSignIn
          auto
          signInPath={signInPath}
          email={form.email.trim()}
          signInPass={form.created.signInPass}
          returnTo={form.created.existing ? WANTED_LMS_PATH : ADMIN_HOME}
          label={PASSWORD.open}
        />
      ) : (
        <>
          <CurrentForm
            {...{ form, card, passwordRequired, companyOnly, google }}
            origin={props.origin}
          />
          <GoogleForm id={GOOGLE_FORM} returnTo="/" signUp company={form.name} />
        </>
      )}
    </EntryPage>
  );
}
