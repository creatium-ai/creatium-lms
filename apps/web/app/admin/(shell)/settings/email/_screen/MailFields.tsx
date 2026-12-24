'use client';

import { TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { OTHER } from './account';
import type { MailField } from './change';
import * as C from './copy';
import type { MailForm } from './useMailForm';

function input(form: MailForm, field: MailField) {
  const { answer } = form;
  const invalid = answer?.kind === 'invalid' && answer.fields.includes(field);
  return {
    autoComplete: 'off',
    spellCheck: false,
    readOnly: form.doing !== null,
    value: form.values[field],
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

export function MailFields({ form }: { form: MailForm }): JSX.Element {
  const keep = form.reuse ? 'Leave blank to keep the saved password.' : '';
  return (
    <>
      <AccountFields form={form} />
      <TextField
        type="password"
        label={form.provider === OTHER ? 'Password' : 'App password'}
        hint={[form.provider.hint, keep].filter(Boolean).join(' ')}
        data-1p-ignore=""
        data-lpignore="true"
        {...input(form, 'password')}
      />
      <TextField
        label="Sender name"
        hint="The name people see in their inbox."
        {...input(form, 'fromName')}
      />
      <TextField label="Sender address" type="email" {...input(form, 'fromAddress')} />
    </>
  );
}
