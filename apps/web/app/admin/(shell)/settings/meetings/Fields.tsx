'use client';

import { TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { MeetingsField } from './change';
import { ADDRESS, FIELD_ERRORS, SECRET } from './copy';
import type { MeetingsForm } from './useMeetingsForm';

const errorOf = ({ answer }: MeetingsForm, field: MeetingsField): string | undefined =>
  answer?.kind === 'invalid' && answer.fields.includes(field) ? FIELD_ERRORS[field] : undefined;

/** Where the server is and, unless the saved one is used, its secret. */
export function Fields({ form }: { form: MeetingsForm }): JSX.Element {
  const { doing, secretOpen, settings, type, typed } = form;
  return (
    <>
      <TextField
        type="url"
        label={ADDRESS.label}
        placeholder={ADDRESS.placeholder}
        hint={ADDRESS.hint}
        error={errorOf(form, 'address')}
        autoComplete="off"
        spellCheck={false}
        readOnly={doing !== null}
        value={typed.address}
        onChange={(event) => type({ address: event.target.value })}
      />
      {secretOpen ? (
        <TextField
          type="password"
          label={settings.server ? SECRET.again : SECRET.label}
          placeholder={SECRET.placeholder}
          hint={SECRET.hint}
          error={errorOf(form, 'secret')}
          // Password managers skip it too: it is not this person's password.
          autoComplete="off"
          data-1p-ignore=""
          data-lpignore="true"
          spellCheck={false}
          readOnly={doing !== null}
          value={typed.secret}
          onChange={(event) => type({ secret: event.target.value })}
        />
      ) : null}
    </>
  );
}
