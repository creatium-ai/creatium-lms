'use client';

import { TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { OTHER } from './account';
import type { MailField } from './change';
import * as C from './copy';
import type { MailForm } from './useMailForm';

function example({ provider }: MailForm, field: MailField): string {
  if (field === 'password') {
    return provider === OTHER ? 'Your password' : 'Your app password';
  }
  return C.EXAMPLES[field];
}

function input(form: MailForm, field: MailField) {
  const { answer } = form;
  const invalid = answer?.kind === 'invalid' && answer.fields.includes(field);
  return {
    autoComplete: 'off',
    spellCheck: false,
    readOnly: form.doing !== null,
    value: form.values[field],
    placeholder: example(form, field),
    error: invalid ? C.FIELD_ERRORS[field] : undefined,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => form.type(field, event.target.value),
  };
}

function AccountFields({ form }: { form: MailForm }): JSX.Element {
  if (form.provider !== OTHER) {
    return <TextField label="Email address" type="email" {...input(form, 'username')} />;
  }
  return (
    <>
      <TextField
        label="Server"
        hint="The outgoing mail server your provider gave you."
        {...input(form, 'host')}
      />
      <TextField label="Port" inputMode="numeric" {...input(form, 'port')} />
      <TextField
        label="User name"
        hint={
          form.settings.settings?.hasPassword
            ? undefined
            : 'Leave both user name and password blank if your server doesn’t need a login.'
        }
        {...input(form, 'username')}
      />
    </>
  );
}

function passwordHint({ provider, reuse, settings }: MailForm): string {
  const lost = settings.settings?.passwordLost ? C.PASSWORD_LOST : '';
  const keep = reuse ? 'Leave blank to keep the saved password.' : lost;
  return [provider.hint, keep].filter(Boolean).join(' ');
}

/** Who signs in to the mail server. */
export function LoginFields({ form }: { form: MailForm }): JSX.Element {
  return (
    <>
      <AccountFields form={form} />
      <TextField
        type="password"
        label={form.provider === OTHER ? 'Password' : 'App password'}
        hint={passwordHint(form)}
        data-1p-ignore=""
        data-lpignore="true"
        {...input(form, 'password')}
      />
    </>
  );
}

/** Who the email says it is from. */
export function SenderFields({ form }: { form: MailForm }): JSX.Element {
  return (
    <>
      <TextField
        label="Sender name"
        hint="The name people see in their inbox."
        {...input(form, 'fromName')}
      />
      <TextField label="Sender address" type="email" {...input(form, 'fromAddress')} />
    </>
  );
}
