import { useRef, useState, type FormEvent, type RefObject } from 'react';
import type { PasswordResult } from '../_actions/create-password';
import {
  errorsOf,
  outcomeOf,
  type Ended,
  type FieldErrors,
  type FormProblem,
  type Outcome,
} from '../_state/password-messages';
import {
  firstInvalid,
  problemsOf,
  type Asks,
  type JoinField,
  type Typed,
} from '../_state/password-rules';

/** Sends what was typed to this app's own server, the only thing that talks to the API. */
export type Join = (typed: Typed) => Promise<PasswordResult>;

export interface PasswordFormOptions {
  join: Join;
  asks: Asks;
  /** The form is done with: they joined, or cannot join through this link. */
  onEnd: (end: Ended) => void;
}

export type PasswordInputs = Record<JoinField, RefObject<HTMLInputElement | null>>;

export interface PasswordForm {
  asks: Asks;
  typed: Typed;
  errors: FieldErrors;
  /** A problem that is not about one field. */
  problem: FormProblem | null;
  sending: boolean;
  inputs: PasswordInputs;
  type: (field: JoinField, value: string) => void;
  submit: (event: FormEvent) => void;
}

const EMPTY: Typed = { name: '', password: '' };

// A call that throws never reached the server, or its answer was lost on the way back.
async function ask(join: Join, typed: Typed): Promise<Outcome> {
  try {
    return outcomeOf(await join(typed));
  } catch {
    return { kind: 'problem', problem: 'unavailable' };
  }
}

interface Said {
  errors: FieldErrors;
  problem: FormProblem | null;
  /** Puts a line under each field named, takes the others away, and moves the focus. */
  say: (errors: FieldErrors, focus?: JoinField) => void;
  setProblem: (problem: FormProblem) => void;
  forget: (field: JoinField) => void;
}

/** What the form says is wrong: under a field, or above the button when it is no field's fault. */
function useSaid(inputs: PasswordInputs): Said {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const say = (next: FieldErrors, focus?: JoinField): void => {
    setProblem(null);
    setErrors(next);
    if (focus) {
      inputs[focus].current?.focus();
    }
  };
  const forget = (field: JoinField): void =>
    setErrors((before) => ({ ...before, [field]: undefined }));
  return { errors, problem, say, setProblem, forget };
}

/** The fields of the page: what is typed, what is wrong, and the one send at a time. */
export function usePasswordForm({ join, asks, onEnd }: PasswordFormOptions): PasswordForm {
  const inputs: PasswordInputs = { name: useRef(null), password: useRef(null) };
  const said = useSaid(inputs);
  const busy = useRef(false);
  const [typed, setTyped] = useState(EMPTY);
  const [sending, setSending] = useState(false);
  const send = async (): Promise<void> => {
    busy.current = true;
    setSending(true);
    const outcome = await ask(join, typed);
    if (outcome.kind === 'ended') {
      onEnd(outcome);
      return;
    }
    busy.current = false;
    setSending(false);
    if (outcome.kind === 'fields') {
      said.say(outcome.errors, outcome.errors.name ? 'name' : 'password');
    } else {
      said.setProblem(outcome.problem);
    }
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    // A second Enter or click lands before the first render that shows the button as busy.
    if (busy.current) {
      return;
    }
    const problems = problemsOf(typed, asks);
    const invalid = firstInvalid(problems);
    said.say(errorsOf(problems), invalid);
    if (!invalid) {
      void send();
    }
  };
  const type = (field: JoinField, value: string): void => {
    setTyped((before) => ({ ...before, [field]: value }));
    said.forget(field);
  };
  return { ...said, asks, typed, sending, inputs, type, submit };
}
