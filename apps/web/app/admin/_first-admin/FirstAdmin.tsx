'use client';

import { styled } from '@mui/material/styles';
import { Button, Notice, TextField } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';
import type { FirstAdminState } from '@open-lms/contracts';
import type { EntryBrand } from '../_entry/BrandName';
import { SETUP_PATH } from '../_entry/copy';
import { EntryPage } from '../_entry/EntryPage';
import { ADMIN_HOME } from '../_menu/menu';
import { FIRST_ADMIN_COPY as C } from './copy';
import type { FieldName } from './fields';
import {
  useFirstAdminForm,
  type Create,
  type Ending,
  type FirstAdminForm,
} from './useFirstAdminForm';

const COMPLETE: Readonly<Record<FieldName, string>> = {
  firstName: 'given-name',
  lastName: 'family-name',
  email: 'username',
  password: 'new-password',
};

/** Side by side, so the button is in view on a laptop. */
const Names = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  alignItems: 'start',
  gap: 12,
});

interface FieldProps {
  name: FieldName;
  form: FirstAdminForm;
  type?: string;
  hint?: string;
  suffix?: ReactNode;
}

const Field = ({ name, form, type = 'text', hint, suffix }: FieldProps): JSX.Element => (
  <TextField
    size="lg"
    name={name}
    label={C[name]}
    placeholder={C.examples[name]}
    type={type}
    // An error that is the hint word for word is said once.
    hint={form.errors[name] === hint ? undefined : hint}
    suffix={suffix}
    autoComplete={COMPLETE[name]}
    value={form.typed[name]}
    error={form.errors[name]}
    required
    readOnly={form.sending}
    onChange={(event) => form.type(name, event.target.value)}
  />
);

function Password({ form }: { form: FirstAdminForm }): JSX.Element {
  const [shown, setShown] = useState(false);
  const word = shown ? C.hide : C.show;
  const toggle = (
    <Button
      variant="tertiary"
      size="sm"
      aria-label={`${word} password`}
      onClick={() => setShown((before) => !before)}
    >
      {word}
    </Button>
  );
  return (
    <Field
      name="password"
      form={form}
      type={shown ? 'text' : 'password'}
      hint={C.passwordHint}
      suffix={toggle}
    />
  );
}

interface AskProps {
  create: Create;
  onEnd: (ending: Ending, email: string) => void;
}

function Ask({ create, onEnd }: AskProps): JSX.Element {
  const form = useFirstAdminForm(create, onEnd);
  return (
    // Sent by a browser before the page is ready, it is a post: never the password in the address.
    <form method="post" noValidate onSubmit={form.submit} aria-label={C.cardTitle}>
      <h2>{C.cardTitle}</h2>
      <Names>
        <Field name="firstName" form={form} />
        <Field name="lastName" form={form} />
      </Names>
      <Field name="email" form={form} type="email" />
      <Password form={form} />
      {form.problem ? (
        <Notice tone="warning">
          <span role="alert">{C[form.problem]}</span>
        </Notice>
      ) : null}
      <Button type="submit" size="lg" fullWidth loading={form.sending} busyLabel={C.creating}>
        {C.create}
      </Button>
    </form>
  );
}

interface EndedProps {
  ending: Ending;
  email: string;
  signInPath: string;
}

/** The account is there: sign-in follows by itself, and setup after it. */
function Ended({ ending, email, signInPath }: EndedProps): JSX.Element {
  const created = ending === 'created';
  const form = useRef<HTMLFormElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const gone = useRef(false);
  useEffect(() => {
    title.current?.focus();
    if (created && !gone.current) {
      gone.current = true;
      form.current?.requestSubmit();
    }
  }, [created]);
  return (
    <>
      <h2 ref={title} tabIndex={-1}>
        {created ? C.created : C.tooLate}
      </h2>
      <p>{created ? C.createdBody : C.tooLateBody}</p>
      <form ref={form} action={signInPath} method="post">
        <input type="hidden" name="returnTo" value={created ? SETUP_PATH : ADMIN_HOME} />
        {created ? <input type="hidden" name="email" value={email} /> : null}
        <Button type="submit" size="lg" fullWidth>
          {C.signIn}
        </Button>
      </form>
    </>
  );
}

const Closed = (): JSX.Element => (
  <>
    <h2>{C.closed}</h2>
    <p>{C.closedBody}</p>
  </>
);

export interface FirstAdminProps {
  state: Exclude<FirstAdminState, 'done'>;
  brand: EntryBrand;
  /** Where sign-in lives. Handed in: the module that knows it is for the server only. */
  signInPath: string;
  create: Create;
}

/** Stands in for sign-in on a new install, where nobody can sign in yet. */
export function FirstAdmin({ state, brand, signInPath, create }: FirstAdminProps): JSX.Element {
  const [ended, setEnded] = useState<{ ending: Ending; email: string } | null>(null);
  const asking = state === 'open' && !ended;
  const first =
    state === 'open' ? (
      <Ask create={create} onEnd={(ending, email) => setEnded({ ending, email })} />
    ) : (
      <Closed />
    );
  return (
    <EntryPage brand={brand} label={C.cardTitle} title={C.title} lead={asking ? C.lead : ''}>
      {ended ? <Ended {...ended} signInPath={signInPath} /> : first}
    </EntryPage>
  );
}
