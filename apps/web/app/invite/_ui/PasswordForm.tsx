'use client';

import { Button, TextField } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { NewPassword } from '../../_ui/NewPassword';
import { useIsClient } from '../../_ui/useIsClient';
import { useTypedEarly } from '../../_ui/useTypedEarly';
import * as C from './copy';
import { Action, Fields, FormFoot, Problem } from './styles';
import type { PasswordForm as Form } from './usePasswordForm';

/**
 * The end of the form: a problem that is no field's fault, announced at once with the way to send
 * again, then the one button. On a low screen the message pushes the button down, so both are
 * brought into view.
 */
function Foot({ form }: { form: Form }): JSX.Element {
  const foot = useRef<HTMLDivElement>(null);
  // Before the page's scripts run, a press would only load the page again.
  const isReady = useIsClient();
  useEffect(() => {
    if (form.problem) {
      // Not returned: some browsers answer a scroll with a promise, which is no clean-up.
      foot.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [form.problem]);
  const again = (
    <Button type="submit" variant="secondary" size="sm">
      {C.TRY_AGAIN}
    </Button>
  );
  return (
    <FormFoot ref={foot}>
      {form.problem ? (
        <Problem tone="warning" action={again}>
          {/* Only the sentence is the alert: with the button in it, the button's name is read too. */}
          <span role="alert">{C.FORM_PROBLEMS[form.problem]}</span>
        </Problem>
      ) : null}
      <Action>
        <Button
          type="submit"
          size="lg"
          loading={form.sending}
          busyLabel={C.CREATING}
          disabled={!isReady}
        >
          {C.CREATE}
        </Button>
      </Action>
    </FormFoot>
  );
}

const Name = ({ form }: { form: Form }): JSX.Element => (
  <TextField
    ref={form.inputs.name}
    size="lg"
    label={C.NAME}
    placeholder={C.NAME_EXAMPLE}
    autoComplete="name"
    aria-required
    value={form.typed.name}
    error={form.errors.name}
    readOnly={form.sending}
    onChange={(event) => form.type('name', event.target.value)}
  />
);

export interface PasswordFormProps {
  form: Form;
  /** Whose password this is. A password manager saves it with the password. */
  email: string;
}

/**
 * It is sent by `form.submit`. A browser that sends the form itself, before the page is ready,
 * posts it, and no field has a name: the password can never end up in the address.
 */
export function PasswordForm({ form, email }: PasswordFormProps): JSX.Element {
  const { asksName, passwordOptional } = form.asks;
  useTypedEarly(
    (['name', 'password'] as const).map((field) => ({
      input: form.inputs[field],
      value: form.typed[field],
      keep: (typed) => form.type(field, typed),
    })),
  );
  return (
    <Fields method="post" onSubmit={form.submit} noValidate>
      {asksName ? <Name form={form} /> : null}
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      <NewPassword
        ref={form.inputs.password}
        label={passwordOptional ? C.PASSWORD_OPTIONAL : C.PASSWORD}
        // What is short is said once there is something to say it about.
        hint={passwordOptional ? '' : undefined}
        value={form.typed.password}
        error={form.errors.password}
        readOnly={form.sending}
        onChange={(typed) => form.type('password', typed)}
      />
      <Foot form={form} />
    </Fields>
  );
}
