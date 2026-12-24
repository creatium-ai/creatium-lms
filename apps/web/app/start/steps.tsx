'use client';

import { CompanySignUpBody } from '@open-lms/contracts';
import { Button, TextField } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { NewPassword } from '../_ui/NewPassword';
import { SITE_SIGN_IN_PATH } from '../admin/_entry/copy';
import { FootLink } from '../admin/_entry/entry-styles';
import { Address } from './Address';
import { CODE, PASSWORD, START } from './copy';
import { ERROR, type Problem } from './problems';
import * as S from './start-styles';
import type { SignUpForm } from './useSignUp';

const said = (form: SignUpForm, ...of: Problem[]): ReactNode =>
  form.problem && of.includes(form.problem) ? (
    <span role="alert">{ERROR[form.problem]}</span>
  ) : undefined;

const HaveAccount = (): JSX.Element => (
  <S.Foot>
    <span>
      {START.account} <FootLink href={SITE_SIGN_IN_PATH}>{START.signIn}</FootLink>
    </span>
  </S.Foot>
);

const Email = ({ form, busy }: { form: SignUpForm; busy: boolean }): JSX.Element => (
  <TextField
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

export function Details({ form, origin }: { form: SignUpForm; origin: string }): JSX.Element {
  const busy = form.busy !== undefined;
  return (
    <>
      <S.Fields>
        <div>
          <TextField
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
          <Address form={form} origin={origin} />
        </div>
        <Email form={form} busy={busy} />
      </S.Fields>
      <Button type="submit" size="lg" loading={busy}>
        {START.continue}
      </Button>
      <HaveAccount />
    </>
  );
}

/** One field and not six: a phone fills it in by itself, and a screen reader reads it as one. */
export function Code({ form }: { form: SignUpForm }): JSX.Element {
  const busy = form.busy !== undefined;
  return (
    <>
      <S.Code>
        <TextField
          label={CODE.label}
          placeholder={CODE.example}
          size="lg"
          inputMode="numeric"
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
        error={said(form, 'password', 'short')}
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
