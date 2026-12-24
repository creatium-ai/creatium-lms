import { useRef, useState, type FormEvent } from 'react';
import type { FirstAdminAnswer } from '../../_api/first-admin';
import {
  errorsFrom,
  FIELD_NAMES,
  NOTHING_TYPED,
  problemsIn,
  type FieldErrors,
  type FieldName,
  type Typed,
} from './fields';

export type Create = (typed: Typed & { code?: string }) => Promise<FirstAdminAnswer>;
type Problem = 'noCode' | 'wait' | 'unavailable';
export type Ending = 'created' | 'too_late';

export interface FirstAdminForm {
  typed: Typed;
  errors: FieldErrors;
  /** A problem that is no field's fault. */
  problem: Problem | null;
  sending: boolean;
  type: (name: FieldName, value: string) => void;
  submit: (event: FormEvent<HTMLFormElement>) => void;
}

/** The install's link ends in `#setup=...`: a browser keeps that part out of every request and log. */
function codeInLink(): { code?: string } {
  const code = new URLSearchParams(window.location.hash.slice(1)).get('setup');
  return code ? { code } : {};
}

function problemOf({ kind }: FirstAdminAnswer): Problem {
  if (kind === 'no_code') {
    return 'noCode';
  }
  return kind === 'wait' ? 'wait' : 'unavailable';
}

// A call that throws never reached the server, or its answer was lost on the way back.
const ask = (create: Create, typed: Typed): Promise<FirstAdminAnswer> =>
  create({ ...typed, ...codeInLink() }).catch(() => ({ kind: 'unavailable' }) as const);

/** Moves the focus to the first field that is wrong. False when none is. */
function focusFirst(form: HTMLFormElement, errors: FieldErrors): boolean {
  const first = FIELD_NAMES.find((name) => errors[name] !== undefined);
  form.querySelector<HTMLInputElement>(`input[name="${first}"]`)?.focus();
  return first !== undefined;
}

/** The line under each field that is wrong. */
function useErrors() {
  const [errors, setErrors] = useState<FieldErrors>({});
  const say = (form: HTMLFormElement, next: FieldErrors): boolean => {
    setErrors(next);
    return focusFirst(form, next);
  };
  const forget = (name: FieldName): void =>
    setErrors((before) => ({ ...before, [name]: undefined }));
  return { errors, say, forget };
}

export function useFirstAdminForm(
  create: Create,
  onEnd: (ending: Ending, email: string) => void,
): FirstAdminForm {
  const busy = useRef(false);
  const [typed, setTyped] = useState(NOTHING_TYPED);
  const { errors, say, forget } = useErrors();
  const [problem, setProblem] = useState<FirstAdminForm['problem']>(null);
  const [sending, setSending] = useState(false);

  const send = async (form: HTMLFormElement): Promise<void> => {
    busy.current = true;
    setSending(true);
    const answer = await ask(create, typed);
    if (answer.kind === 'created' || answer.kind === 'too_late') {
      onEnd(answer.kind, typed.email.trim());
      return;
    }
    busy.current = false;
    setSending(false);
    if (answer.kind === 'refused' && say(form, errorsFrom(answer.fields))) {
      return;
    }
    setProblem(problemOf(answer));
  };

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    // A second Enter lands before the first render that shows the button as busy.
    if (busy.current) {
      return;
    }
    setProblem(null);
    if (!say(event.currentTarget, problemsIn(typed))) {
      void send(event.currentTarget);
    }
  };

  const type = (name: FieldName, value: string): void => {
    setTyped((before) => ({ ...before, [name]: value }));
    forget(name);
  };
  return { typed, errors, problem, sending, type, submit };
}
