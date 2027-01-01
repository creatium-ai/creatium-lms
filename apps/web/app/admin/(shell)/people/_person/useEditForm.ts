import { PersonChangesBody, type OwnField, type Person } from '@open-lms/contracts';
import { useEffect, useId, useState, type FormEvent } from 'react';
import type { Heard } from '../../../_form/save-seen';
import { useSeen } from '../../../_form/useSeen';
import { FIELDS, isWorkKey, ownKey, type EditKey, type Field } from '../_actions/fields';
import { FIELD_COPY, REASON_COPY } from '../_copy/reasons';
import { WORK_COPY } from '../_copy/work';
import { cleaned, editOf, firstWrong, partsOf, valuesOf, type Values } from './edit-values';
import { canHold, HALF_A_DATE, OWN_VALUE_COPY } from './own-values';
import type { Reason } from './rules';
import { canStart } from './work-values';
import type { PersonChanges, SentResult } from './usePersonChanges';

type Errors = Partial<Values>;

const MOVED: ReadonlySet<Reason> = new Set(['email_moved', 'name_moved', 'own_moved']);
const AT_THE_EMAIL: ReadonlySet<Reason> = new Set(['email_taken', 'email_fixed']);

const heard =
  (fields: readonly OwnField[]) =>
  (result: SentResult | null): Heard<Values> => {
    if (result?.kind === 'refused' && MOVED.has(result.reason)) {
      return { kind: 'moved', now: result.person && valuesOf(result.person, fields) };
    }
    return { kind: result?.kind === 'unreachable' ? 'lost' : 'other' };
  };

const isField = (key: EditKey): key is Field => (FIELDS as readonly string[]).includes(key);

function copyFor(key: EditKey, fields: readonly OwnField[]): string | undefined {
  if (isField(key)) {
    return FIELD_COPY[key];
  }
  if (isWorkKey(key)) {
    return WORK_COPY[key];
  }
  const own = fields.find(({ id }) => ownKey(id) === key);
  return own && OWN_VALUE_COPY[own.kind];
}

/** What to say at each of these when it cannot be stored. */
const errorsFor = (keys: readonly EditKey[], fields: readonly OwnField[]): Errors =>
  Object.fromEntries(
    keys.flatMap((key) => {
      const said = copyFor(key, fields);
      return said ? [[key, said]] : [];
    }),
  );

/** The field errors the answer to an edit puts on the form; none when it has none. */
function errorsOf(result: SentResult | null, fields: readonly OwnField[]): Errors {
  if (result?.kind === 'invalid') {
    return errorsFor(result.fields, fields);
  }
  if (result?.kind !== 'refused' || MOVED.has(result.reason)) {
    return {};
  }
  const said = REASON_COPY[result.reason];
  return AT_THE_EMAIL.has(result.reason)
    ? { email: said }
    : Object.fromEntries((result.keys ?? []).map((key) => [key, said]));
}

/** The email as a first sign-in has fixed it meanwhile. */
const fixedEmailOf = (result: SentResult | null): string | undefined =>
  result?.kind === 'refused' && result.reason === 'email_fixed' ? result.person?.email : undefined;

export interface EditFormProps {
  person: Person;
  /** The company's own fields, in its order. */
  fields: readonly OwnField[];
  changes: PersonChanges;
  onClose: () => void;
}

/** A date that is only half typed reaches the page as nothing, which would take the old one away. */
const isHalfTyped = (id: string): boolean => {
  const input = document.getElementById(id);
  return input instanceof HTMLInputElement && input.validity.badInput;
};

/**
 * What is wrong before anything is sent. Only what this save changes is looked at: something old that
 * nobody touched stops no other field. A date that is half typed can look like no change.
 */
function wrongIn(
  change: Partial<Values>,
  fields: readonly OwnField[],
  idOf: (key: EditKey) => string,
) {
  const { displayName, email } = change;
  const errors: Errors = {};
  if (isHalfTyped(idOf('startDate')) || !canStart(change.startDate ?? '')) {
    errors.startDate = WORK_COPY.startDate;
  }
  for (const field of fields) {
    const key = ownKey(field.id);
    if (isHalfTyped(idOf(key))) {
      errors[key] = HALF_A_DATE;
    } else if (!canHold(field, change[key] ?? '')) {
      errors[key] = OWN_VALUE_COPY[field.kind];
    }
  }
  const checked = PersonChangesBody.safeParse({ displayName, email });
  const names = checked.success ? [] : checked.error.issues.map(({ path }) => path[0]);
  return {
    ...errorsFor(
      FIELDS.filter((field) => names.includes(field)),
      fields,
    ),
    ...errors,
  };
}

/** What is typed, what is wrong with it, and the id of each input. */
function useValues(person: Person, fields: readonly OwnField[]) {
  const base = useId();
  const [values, setValues] = useState(() => valuesOf(person, fields));
  const [errors, setErrors] = useState<Errors>({});
  const idOf = (key: EditKey): string => `${base}-${key}`;
  const wrong = firstWrong(errors, fields);
  const focus = wrong && idOf(wrong);
  // Once the error is on screen to be read.
  useEffect(() => {
    if (focus) {
      document.getElementById(focus)?.focus();
    }
  }, [errors, focus]);
  const set = (key: EditKey, value: string) => setValues((typed) => ({ ...typed, [key]: value }));
  return { values, setValues, set, errors, setErrors, idOf };
}

export function useEditForm({ person, fields: now, changes, onClose }: EditFormProps) {
  // The page can be drawn again with someone else's change while this is open. A field that was
  // deleted since is not asked for any more, and a new one waits until the form is opened again.
  const [opened] = useState(() => valuesOf(person, now));
  const fields = now.filter(({ id }) => ownKey(id) in opened);
  const seen = useSeen(opened);
  const parts = partsOf(person, fields);
  const { setValues, setErrors, ...form } = useValues(person, fields);
  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const mine = cleaned(form.values, fields);
    const wrong = wrongIn(seen.changeOf(mine, parts) ?? {}, fields, form.idOf);
    setErrors(wrong);
    if (Object.keys(wrong).length > 0) {
      return;
    }
    const saved = await seen.save(mine, {
      parts,
      send: (change) => changes.run({ kind: 'edit', changes: editOf(change, fields) }),
      hear: heard(fields),
    });
    // Left out when all is as it was typed already.
    if (saved.answer === undefined || saved.answer?.kind === 'done') {
      onClose();
      return;
    }
    const fixed = fixedEmailOf(saved.answer);
    setValues((typed) => {
      const shown = saved.theirs ? saved.values : typed;
      return { ...shown, email: fixed ?? shown.email };
    });
    setErrors(errorsOf(saved.answer, fields));
  };
  return { ...form, fields, submit, theirs: seen.theirs };
}

export type EditForm = ReturnType<typeof useEditForm>;
