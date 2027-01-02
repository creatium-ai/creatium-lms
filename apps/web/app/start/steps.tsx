'use client';

import { CompanySignUpBody } from '@open-lms/contracts';
import { Button, TextField } from '@open-lms/maker-ui';
import { useRef, type JSX, type ReactNode, type RefObject } from 'react';
import { NewPassword } from '../_ui/NewPassword';
import { useIsClient } from '../_ui/useIsClient';
import { useTypedEarly } from '../_ui/useTypedEarly';
import { SITE_SIGN_IN_PATH } from '../admin/_entry/copy';
import { FootLink } from '../admin/_entry/entry-styles';
import { GoogleButton, IfGoogle, type Offered } from '../admin/_entry/GoogleWay';
import { Address } from './Address';
import { CODE, PASSWORD, START } from './copy';
import { ERROR, type Problem } from './problems';
import * as S from './start-styles';
import type { SignUpForm } from './useSignUp';

type Said = Pick<SignUpForm, 'problem'>;

const wordsFor = (form: Said, ...of: Problem[]): string | undefined =>
  form.problem && of.includes(form.problem) ? ERROR[form.problem] : undefined;

const said = (form: Said, ...of: Problem[]): ReactNode => {
  const words = wordsFor(form, ...of);
  return words ? <span role="alert">{words}</span> : undefined;
};

const HaveAccount = (): JSX.Element => (
  <S.Foot>
    <span>
      {START.account} <FootLink href={SITE_SIGN_IN_PATH}>{START.signIn}</FootLink>
    </span>
  </S.Foot>
);

interface FieldProps {
  form: SignUpForm;
  busy: boolean;
  input: RefObject<HTMLInputElement | null>;
}

const Name = ({ form, busy, input }: FieldProps): JSX.Element => (
  <TextField
    ref={input}
    label={START.name}
    placeholder={START.nameExample}
    size="lg"
    autoComplete="organization"
    aria-required
    readOnly={busy}
    maxLength={CompanySignUpBody.shape.name.maxLength ?? undefined}
    value={form.name}
    onChange={(event) => form.update({ name: event.target.value })}
    error={said(form, 'name')}
  />
);

const Email = ({ form, busy, input }: FieldProps): JSX.Element => (
  <TextField
    ref={input}
    label={START.email}
    placeholder={START.emailExample}
    size="lg"
    type="email"
    inputMode="email"
    autoComplete="email"
    autoCapitalize="none"
    aria-required
    readOnly={busy}
    value={form.email}
    onChange={(event) => form.update({ email: event.target.value })}
    error={said(form, 'email')}
  />
);

/** The id of the form of that button. It cannot stand inside the form with the fields. */
export const GOOGLE_FORM = 'continue-with-google';

interface DetailsProps extends Offered {
  form: SignUpForm;
  origin: string;
  /** Google has proved the address, so only the company is asked. */
  companyOnly: boolean;
}

const Google = ({ google }: Offered): JSX.Element => (
  <IfGoogle google={google}>
    <GoogleButton form={GOOGLE_FORM} />
  </IfGoogle>
);

export function Details({ form, origin, companyOnly, google }: DetailsProps): JSX.Element {
  const busy = form.busy !== undefined;
  const name = useRef<HTMLInputElement>(null);
  const email = useRef<HTMLInputElement>(null);
  useTypedEarly([
    { input: name, value: form.name, keep: (typed) => form.update({ name: typed }) },
    { input: email, value: form.email, keep: (typed) => form.update({ email: typed }) },
  ]);
  // Before the page's scripts run, a press would only load the page again.
  const isReady = useIsClient();
  return (
    <>
      <S.Fields>
        <div>
          <Name form={form} busy={busy} input={name} />
          <Address form={form} origin={origin} />
        </div>
        {companyOnly ? null : <Email form={form} busy={busy} input={email} />}
      </S.Fields>
      <Button type="submit" size="lg" loading={busy} disabled={!isReady}>
        {START.continue}
      </Button>
      {companyOnly && form.problem !== 'google' ? null : <Google google={google} />}
      {companyOnly ? null : <HaveAccount />}
    </>
  );
}

export interface CodeForm extends Said, Pick<SignUpForm, 'code' | 'again' | 'typeCode'> {
  busy?: string;
  run: (job: 'send') => Promise<void>;
}

interface CodeProps {
  form: CodeForm;
  /** The code can have letters too, so a phone shows all its keys. */
  letters?: boolean;
}

/** One field and not six: a phone fills it in by itself, and a screen reader reads it as one. */
export function Code({ form, letters = false }: CodeProps): JSX.Element {
  const busy = form.busy !== undefined;
  return (
    <>
      <S.Code>
        <TextField
          label={CODE.label}
          placeholder={CODE.example}
          size="lg"
          inputMode={letters ? 'text' : 'numeric'}
          autoCapitalize={letters ? 'characters' : undefined}
          spellCheck={false}
          autoComplete="one-time-code"
          aria-required
          value={form.code}
          readOnly={busy}
          onChange={(event) => form.typeCode(event.target.value)}
          error={said(form, 'code', 'old')}
        />
      </S.Code>
      <Button type="submit" size="lg" loading={form.busy === 'check'} busyLabel={CODE.checking}>
        {START.continue}
      </Button>
      <S.Foot>
        <S.TextButton type="button" disabled={busy} onClick={() => void form.run('send')}>
          {CODE.again}
        </S.TextButton>
        <span role="status">{form.again ? CODE.sentAgain : ''}</span>
      </S.Foot>
    </>
  );
}

export function Password({ form, required }: { form: SignUpForm; required: boolean }): JSX.Element {
  const busy = form.busy !== undefined;
  return (
    <>
      {/* So a password manager keeps the new password with the right email. */}
      <input type="email" autoComplete="username" value={form.email} readOnly hidden />
      <NewPassword
        value={form.password}
        readOnly={busy}
        error={wordsFor(form, 'password', 'short')}
        alerts
        onChange={(password) => form.update({ password })}
      />
      <Button type="submit" size="lg" loading={busy}>
        {PASSWORD.save}
      </Button>
      {required ? null : (
        <S.Foot>
          <S.TextButton
            type="button"
            disabled={busy}
            onClick={() => void form.run('confirm', { password: '' })}
          >
            {PASSWORD.skip}
          </S.TextButton>
        </S.Foot>
      )}
    </>
  );
}
