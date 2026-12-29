// The signed-in person's own password and authenticator: `/me/sign-in`, `/me/password`,
// `/me/google` and `/me/two-step`, by the real API's rules. The mock has no sign-in server, so a test says what it
// starts with through `signInStateOf`.
import { MyPasswordBody, type MySignIn } from '@open-lms/contracts';
import { NOT_VALID, type Answer } from './learning.ts';
import type { Session } from './sessions.ts';

const states = new WeakMap<Session, MySignIn>();

/** A person without a password, who signed in a moment ago. */
export function signInStateOf(session: Session): MySignIn {
  const state = states.get(session) ?? {
    password: { set: false, canChange: true },
    twoStep: { on: false, canTurnOn: true, canTurnOff: false },
    google: { since: '2026-01-05T10:00:00.000Z' },
    fresh: true,
  };
  states.set(session, state);
  return state;
}

const refused = (status: number, code: string): Answer => ({
  ok: false,
  failure: { status, code },
});

function changed(session: Session, allowed: (state: MySignIn) => boolean, next: Partial<MySignIn>) {
  const state = signInStateOf(session);
  if (!allowed(state)) {
    return refused(409, 'conflict');
  }
  if (!state.fresh) {
    return refused(403, 'sign_in_again');
  }
  states.set(session, { ...state, ...next });
  return readOwnSignIn(session);
}

export const readOwnSignIn = (session: Session): Answer => ({
  ok: true,
  body: signInStateOf(session),
});

export const saveOwnPassword = (session: Session, input: unknown): Answer =>
  MyPasswordBody.safeParse(input).success
    ? changed(session, (state) => state.password.canChange, {
        password: { set: true, canChange: true },
      })
    : NOT_VALID;

export function disconnectOwnGoogle(session: Session): Answer {
  states.set(session, { ...signInStateOf(session), google: undefined });
  return readOwnSignIn(session);
}

export const turnOffOwnTwoStep = (session: Session): Answer =>
  changed(session, (state) => state.twoStep?.canTurnOff === true, {
    twoStep: { on: false, canTurnOn: true, canTurnOff: false },
  });
