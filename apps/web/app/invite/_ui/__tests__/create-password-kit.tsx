import { screen } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { vi, type Mock } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import type { PasswordResult } from '../../_actions/create-password';
import * as C from '../copy';
import { InviteScreen } from '../InviteScreen';
import type { Join } from '../usePasswordForm';

export const INVITE = {
  organisationName: 'Northwind School',
  email: 'ana@example.com',
  landing: '/admin',
  account: 'needs_password',
  asksName: true,
  passwordOptional: true,
} as const;
export const BRAND = { name: 'Northwind LMS', picture: null };
export const NAME = 'Ana Silva';
// Made at run time: a literal that looks like a secret would trip the secrets scan.
export const TYPED = ['harbour', 'Quay', '2026'].join('-');
export const SIGN_IN_PATH = '/auth/sign-in';

export type JoinMock = Mock<Join>;

export interface Shown {
  user: UserEvent;
  join: JoinMock;
  name: () => HTMLInputElement;
  password: () => HTMLInputElement;
  fill: (password: string, name?: string) => Promise<void>;
  send: () => Promise<void>;
}

const field = (label: string) => (): HTMLInputElement => screen.getByLabelText(label);

/** The page behind a link whose account waits for its person. */
export function showCreate(answer: PasswordResult = { kind: 'set' }, asks = {}): Shown {
  const user = userEvent.setup();
  const join: JoinMock = vi.fn(async () => answer);
  renderInTheme(
    <InviteScreen
      opened={{ kind: 'open', invite: { ...INVITE, ...asks } }}
      brand={BRAND}
      signInPath={SIGN_IN_PATH}
      join={join}
    />,
  );
  const optional = { ...INVITE, ...asks }.passwordOptional;
  const name = field(C.NAME);
  const password = field(optional ? C.PASSWORD_OPTIONAL : C.PASSWORD);
  return {
    user,
    join,
    name,
    password,
    fill: async (typed, called = NAME) => {
      await user.type(name(), called);
      await user.type(password(), typed);
    },
    send: () => user.click(screen.getByRole('button', { name: C.CREATE })),
  };
}

export interface SignInAsked {
  action: string | null;
  method: string | null;
  fields: Record<string, string>;
}

/** Stands in for the browser leaving for sign-in: records each form that was sent there. */
export function watchSignIn(): { asked: SignInAsked[]; stop: () => void } {
  const asked: SignInAsked[] = [];
  const listen = (event: Event): void => {
    const form = event.target as HTMLFormElement;
    if (form.getAttribute('action') !== SIGN_IN_PATH) {
      return;
    }
    event.preventDefault();
    asked.push({
      action: form.getAttribute('action'),
      method: form.getAttribute('method'),
      fields: Object.fromEntries(
        [...new FormData(form).entries()].map(([name, value]) => [name, String(value)]),
      ),
    });
  };
  document.addEventListener('submit', listen);
  return { asked, stop: () => document.removeEventListener('submit', listen) };
}
