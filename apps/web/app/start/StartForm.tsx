'use client';

import { CompanySignUpBody, CompanySlug, INVITE_LIMITS } from '@open-lms/contracts';
import { Button, TextField } from '@open-lms/maker-ui';
import { useEffect, useRef } from 'react';
import type { EntryBrand } from '../admin/_entry/BrandName';
import { EntryPage } from '../admin/_entry/EntryPage';
import { ADMIN_HOME } from '../admin/_menu/menu';
import { ToSignIn } from '../invite/_ui/ToSignIn';
import { PASSWORD_HINT } from '../invite/_ui/copy';
import { Problem as Notice, Wrap } from '../invite/_ui/styles';
import { ERROR, type Problem } from './problems';
import { useSignUp, type SignUpForm } from './useSignUp';

interface Props {
  brand: EntryBrand;
  origin: string;
  signInPath: string;
}

const error = (issue: Problem | undefined, field: Problem) =>
  issue === field ? <span role="alert">{ERROR[field]}</span> : undefined;

function Address({ form, origin }: { form: SignUpForm; origin: string }) {
  const input = useRef<HTMLInputElement>(null);
  const { slug, edit, alternative } = form.address;
  const taken = error(form.problem, 'taken');
  function choose(value: string) {
    edit(value);
    input.current?.focus();
  }
  return (
    <>
      <TextField
        ref={input}
        label="Company address"
        required
        size="lg"
        readOnly={!!form.busy}
        value={slug}
        maxLength={CompanySlug.maxLength ?? undefined}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        onChange={(event) => edit(event.target.value)}
        hint={
          <>
            <Wrap>{`${origin}/${slug}`}</Wrap>
            <Wrap role="status">
              {alternative && !taken ? ` This address is taken. Try ${alternative}.` : ''}
            </Wrap>
          </>
        }
        error={error(form.problem, 'slug') ?? taken}
      />
      {alternative && (
        <Button variant="secondary" disabled={!!form.busy} onClick={() => choose(alternative)}>
          Use {alternative}
        </Button>
      )}
    </>
  );
}

function Password({ form }: { form: SignUpForm }) {
  return (
    <TextField
      label="Password"
      type="password"
      size="lg"
      autoComplete="new-password"
      required
      minLength={INVITE_LIMITS.passwordMin}
      maxLength={INVITE_LIMITS.passwordMax}
      hint={PASSWORD_HINT}
      autoFocus={form.retryPassword}
      value={form.password}
      readOnly={!!form.busy}
      error={error(form.problem, 'password')}
      onChange={(event) => form.update({ password: event.target.value })}
    />
  );
}

function Details({ form, origin }: { form: SignUpForm; origin: string }) {
  return (
    <>
      <TextField
        label="Company name"
        size="lg"
        required
        autoComplete="organization"
        readOnly={!!form.busy}
        maxLength={CompanySignUpBody.shape.name.maxLength ?? undefined}
        value={form.name}
        onChange={(event) => form.update({ name: event.target.value })}
        error={error(form.problem, 'name')}
      />
      <Address form={form} origin={origin} />
      <TextField
        label="Work email"
        size="lg"
        type="email"
        autoComplete="email"
        required
        readOnly={!!form.busy}
        autoFocus={form.editingEmail}
        value={form.email}
        onChange={(event) => form.update({ email: event.target.value })}
        error={error(form.problem, 'email')}
      />
      <Password form={form} />
    </>
  );
}

function Verification({ form }: { form: SignUpForm }) {
  const code = useRef<HTMLInputElement>(null);
  useEffect(() => code.current?.focus(), [form.id]);
  return (
    <>
      <p>
        Check <Wrap>{form.email}</Wrap> for a code or instructions to sign in.
      </p>
      <TextField
        ref={code}
        label="6-digit code"
        size="lg"
        required
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        value={form.code}
        readOnly={!!form.busy}
        onChange={(event) => form.update({ code: event.target.value })}
        error={error(form.problem, 'code')}
      />
      {form.retryPassword && <Password form={form} />}
    </>
  );
}

function Actions({ form }: { form: SignUpForm }) {
  const { problem, id, busy } = form;
  const submitting = busy === (id ? 'confirm' : 'send');
  return (
    <>
      {problem && ['wait', 'full', 'unavailable'].includes(problem) && (
        <Notice tone="warning">
          <span role="alert">{ERROR[problem]}</span>
        </Notice>
      )}
      <Button type="submit" size="lg" disabled={!!busy} loading={submitting}>
        {id ? 'Create company' : 'Send code'}
      </Button>
      {id && (
        <>
          <Button
            variant="secondary"
            disabled={!!busy}
            loading={busy === 'send'}
            onClick={() => void form.run('send')}
          >
            Send a new code
          </Button>
          <Button variant="tertiary" disabled={!!busy} onClick={form.changeEmail}>
            Change email
          </Button>
        </>
      )}
    </>
  );
}

export function StartForm({ brand, origin, signInPath }: Props) {
  const form = useSignUp();
  return (
    <EntryPage
      brand={brand}
      label="Start free"
      title="Start free"
      lead="Create your company’s learning space."
    >
      {form.created ? (
        <ToSignIn
          auto
          signInPath={signInPath}
          email={form.email.trim()}
          signInPass={form.created.signInPass}
          returnTo={ADMIN_HOME}
          label="Continue to sign in"
        />
      ) : (
        // No named fields. Even before hydration a native form submission cannot send the password.
        <form
          method="post"
          onSubmit={(event) => {
            event.preventDefault();
            void form.run(form.id ? 'confirm' : 'send');
          }}
        >
          {form.id ? <Verification form={form} /> : <Details form={form} origin={origin} />}
          <Actions form={form} />
        </form>
      )}
    </EntryPage>
  );
}
