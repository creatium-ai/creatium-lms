import { PersonChangesBody, type Person } from '@open-lms/contracts';
import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import type { Change, Heard } from '../../../_form/save-seen';
import { useSeen } from '../../../_form/useSeen';
import type { Part } from '../../courses/_form/keep-parts';
import { quoted } from '../../courses/_form/their-changes';
import { FIELDS, type Field } from '../_actions/fields';
import { FIELD_COPY, REASON_COPY } from '../_copy/reasons';
import type { PersonEdit } from './rules';
import type { PersonChanges, SentResult } from './usePersonChanges';

type Errors = Partial<Record<Field, string>>;

type Details = Record<Field, string>;

/** Both as a save stores them. What is stored already can be older than that. */
const cleaned = (name: string, email: string): Details => ({
  displayName: name.trim(),
  email: email.trim().toLowerCase(),
});

const detailsOf = ({ displayName, email }: Person): Details => cleaned(displayName ?? '', email);

const NAME: Part<Details> = {
  label: 'Name',
  fields: ['displayName'],
  say: ({ displayName }) => quoted(displayName),
};
const EMAIL: Part<Details> = {
  label: 'Email',
  fields: ['email'],
  say: ({ email }) => quoted(email),
};

/** The API compares only the email. */
const editOf = ({ was, ...edit }: Change<Details>): PersonEdit =>
  was.email === undefined ? edit : { ...edit, was: { email: was.email } };

function heard(result: SentResult | null): Heard<Details> {
  if (result?.kind === 'refused' && result.reason === 'email_moved') {
    return { kind: 'moved', now: result.person && detailsOf(result.person) };
  }
  return { kind: result?.kind === 'unreachable' ? 'lost' : 'other' };
}

const errorsFor = (fields: readonly string[]): Errors =>
  Object.fromEntries(
    FIELDS.filter((field) => fields.includes(field)).map((f) => [f, FIELD_COPY[f]]),
  );

/** The field errors the answer to an edit puts on the form; null when it has none. */
function errorsOf(result: SentResult | null): Errors | null {
  if (result?.kind === 'invalid') {
    return errorsFor(result.fields);
  }
  const onEmail =
    result?.kind === 'refused' &&
    (result.reason === 'email_taken' || result.reason === 'email_fixed');
  return onEmail ? { email: REASON_COPY[result.reason] } : null;
}

/** The email as a first sign-in has fixed it meanwhile. */
const fixedEmailOf = (result: SentResult | null): string | undefined =>
  result?.kind === 'refused' && result.reason === 'email_fixed' ? result.person?.email : undefined;

export interface EditFormProps {
  person: Person;
  changes: PersonChanges;
  onClose: () => void;
}

type Inputs = Record<Field, RefObject<HTMLInputElement | null>>;

/** Moves focus to the first field with an error, once its error is on screen to be read. */
function useFocusFirstError(errors: Errors, inputs: Inputs): void {
  useEffect(() => {
    const [first] = FIELDS.filter((field) => errors[field] !== undefined);
    if (first) {
      inputs[first].current?.focus();
    }
  }, [errors, inputs]);
}

/** What is typed, and what is wrong with it. */
function useDetails(person: Person) {
  const [name, setName] = useState(person.displayName ?? '');
  const [email, setEmail] = useState(person.email);
  const [errors, setErrors] = useState<Errors>({});
  const displayName = useRef<HTMLInputElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const [inputs] = useState<Inputs>(() => ({ displayName, email: emailInput }));
  useFocusFirstError(errors, inputs);
  const show = (values: Details): void => {
    setName(values.displayName);
    setEmail(values.email);
  };
  return { name, setName, email, setEmail, errors, setErrors, inputs, show };
}

export function useEditForm({ person, changes, onClose }: EditFormProps) {
  // The page can be drawn again with someone else's change while this is open.
  const seen = useSeen(detailsOf(person));
  const parts = person.hasSignedIn ? [NAME] : [NAME, EMAIL];
  const { show, setErrors, ...details } = useDetails(person);
  const hear = (result: SentResult | null | undefined): void => {
    // Left out when all is as it was typed already.
    if (result === undefined || result?.kind === 'done') {
      onClose();
      return;
    }
    details.setEmail((typed) => fixedEmailOf(result) ?? typed);
    setErrors(errorsOf(result) ?? {});
  };
  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const mine = cleaned(details.name, details.email);
    const change = seen.changeOf(mine, parts);
    if (change === null) {
      onClose();
      return;
    }
    const checked = PersonChangesBody.safeParse(editOf(change));
    if (!checked.success) {
      setErrors(errorsFor(checked.error.issues.map((issue) => String(issue.path[0]))));
      return;
    }
    setErrors({});
    const saved = await seen.save(mine, {
      parts,
      send: (change) => changes.run({ kind: 'edit', changes: editOf(change) }),
      hear: heard,
    });
    if (saved.theirs) {
      show(saved.values);
    }
    hear(saved.answer);
  };
  return { ...details, submit, theirs: seen.theirs };
}
