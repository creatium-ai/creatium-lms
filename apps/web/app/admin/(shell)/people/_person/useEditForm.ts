import { PersonChangesBody, type Person } from '@open-lms/contracts';
import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { fieldsToSend } from '../../../_form/fields-to-send';
import { useLostSaves } from '../../../_form/useLostSaves';
import { FIELDS, type Field } from '../_actions/fields';
import { FIELD_COPY, REASON_COPY } from '../_copy/reasons';
import type { PersonEdit } from './rules';
import type { PersonChanges, SentResult } from './usePersonChanges';

type Errors = Partial<Record<Field, string>>;

type Details = Required<PersonEdit>;

/** Both as a save stores them. What is stored already can be older than that. */
const cleaned = (name: string, email: string): Details => ({
  displayName: name.trim(),
  email: email.trim().toLowerCase(),
});

/** Only what the form has to send; null when that is nothing. */
function editOf(mine: Details, opened: Details, lost: readonly Details[], isEmailFixed: boolean) {
  const fields = fieldsToSend(mine, opened, lost).filter(
    (field) => !(field === 'email' && isEmailFixed),
  );
  const edit: PersonEdit = Object.fromEntries(fields.map((field) => [field, mine[field]]));
  return fields.length > 0 ? edit : null;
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

export function useEditForm({ person, changes, onClose }: EditFormProps) {
  // The page can be drawn again with someone else's change while this is open.
  const [opened] = useState(() => cleaned(person.displayName ?? '', person.email));
  const { lost, lose } = useLostSaves<Details>();
  const [name, setName] = useState(person.displayName ?? '');
  const [email, setEmail] = useState(person.email);
  const [errors, setErrors] = useState<Errors>({});
  const displayName = useRef<HTMLInputElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const [inputs] = useState<Inputs>(() => ({ displayName, email: emailInput }));
  useFocusFirstError(errors, inputs);
  const hear = (result: SentResult | null, sent: Details): void => {
    if (result?.kind === 'done') {
      onClose();
      return;
    }
    if (result?.kind === 'unreachable') {
      lose(sent);
    }
    setEmail((typed) => fixedEmailOf(result) ?? typed);
    setErrors(errorsOf(result) ?? {});
  };
  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const mine = cleaned(name, email);
    const edit = editOf(mine, opened, lost, person.hasSignedIn);
    if (edit === null) {
      onClose();
      return;
    }
    const checked = PersonChangesBody.safeParse(edit);
    if (!checked.success) {
      setErrors(errorsFor(checked.error.issues.map((issue) => String(issue.path[0]))));
      return;
    }
    setErrors({});
    hear(await changes.run({ kind: 'edit', changes: edit }), mine);
  };
  return { name, setName, email, setEmail, errors, submit, inputs };
}
