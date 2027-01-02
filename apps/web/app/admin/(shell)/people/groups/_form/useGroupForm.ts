'use client';

import { canBeSeen, Group, NewGroupBody } from '@open-lms/contracts';
import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import type { GroupField, Invalid, Refused } from '../_actions/outcome';
import { FIELD_COPY, GROUP_REASONS, reasonText } from '../_copy/groups';

export interface GroupValues {
  name: string;
  description: string;
}
/** The form goes on with these: someone else saved something first. */
export interface GoOn {
  kind: 'go_on';
  values: GroupValues;
}
type Errors = Partial<Record<GroupField, string>>;

interface FormState {
  errors: Errors;
  /** A problem that is not about one field. */
  problem: string | null;
}
const CLEAN: FormState = { errors: {}, problem: null };

// Older groups can have an invisible name. Editing only their description sends no name.
const keptName = NewGroupBody.extend({ name: Group.shape.name });

function checkValues(values: GroupValues, original: string) {
  const kept = original !== '' && values.name === original && !canBeSeen(original);
  return (kept ? keptName : NewGroupBody).safeParse(values);
}

const errorsFor = (fields: readonly string[]): Errors => ({
  ...(fields.includes('name') ? { name: FIELD_COPY.name.invalid } : {}),
  ...(fields.includes('description') ? { description: FIELD_COPY.description.invalid } : {}),
});

function stateOf(result: Invalid | Refused): FormState {
  if (result.kind === 'invalid') {
    return { errors: errorsFor(result.fields), problem: null };
  }
  return result.reason === 'name_taken' || result.reason === 'maybe_yours'
    ? { errors: { name: GROUP_REASONS[result.reason] }, problem: null }
    : { errors: {}, problem: reasonText(result.reason, result.requestId) };
}

export interface GroupForm {
  values: GroupValues;
  set: (field: GroupField, value: string) => void;
  errors: Errors;
  problem: string | null;
  submit: (event: FormEvent) => void;
  name: RefObject<HTMLInputElement | null>;
  description: RefObject<HTMLTextAreaElement | null>;
}

/**
 * A group's name and description, checked here with the rules the API uses. `send` answers with
 * what was wrong, or what to go on with, or null when there is nothing more to show.
 */
export function useGroupForm(
  initial: GroupValues,
  send: (body: NewGroupBody) => Promise<Invalid | Refused | GoOn | null>,
): GroupForm {
  const [values, setValues] = useState(initial);
  const [state, setState] = useState<FormState>(CLEAN);
  const original = useRef(initial.name);
  const name = useRef<HTMLInputElement>(null);
  const description = useRef<HTMLTextAreaElement>(null);
  useEffect(() => name.current?.focus(), []);
  useEffect(() => {
    if (state.errors.name !== undefined) {
      name.current?.focus();
    } else if (state.errors.description !== undefined) {
      description.current?.focus();
    }
  }, [state]);
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const checked = checkValues(values, original.current);
    if (!checked.success) {
      const fields = checked.error.issues.map((issue) => String(issue.path[0]));
      setState({ errors: errorsFor(fields), problem: null });
      return;
    }
    setState(CLEAN);
    void send(checked.data).then((result) => {
      if (result?.kind === 'go_on') {
        setValues(result.values);
      } else if (result !== null) {
        setState(stateOf(result));
      }
    });
  };
  const set = (field: GroupField, value: string): void =>
    setValues((current) => ({ ...current, [field]: value }));
  return { values, set, ...state, submit, name, description };
}
