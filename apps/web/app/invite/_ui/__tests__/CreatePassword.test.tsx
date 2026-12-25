import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PasswordResult } from '../../_actions/create-password';
import * as C from '../copy';
import { INVITE, NAME, showCreate, TYPED } from './create-password-kit';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

beforeEach(() => {
  // jsdom has no scrolling of its own.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

const described = (input: HTMLElement): string =>
  (input.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ');

const REQUIRED = { asksName: false, passwordOptional: false };

describe('the one page a new person joins on', () => {
  it('says who joins what, with two fields and one button', () => {
    const { name, password } = showCreate();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      C.joinTitle(INVITE.organisationName),
    );
    expect(screen.getByText(INVITE.email)).toBeTruthy();
    expect(name().placeholder).toBe(C.NAME_EXAMPLE);
    expect(password().placeholder).toMatch(/\S/);
    const submits = screen
      .getAllByRole('button')
      .filter((button) => button.getAttribute('type') === 'submit');
    expect(submits.map((button) => button.textContent)).toEqual([C.CREATE]);
  });

  it('asks only for a password when the LMS has the name and codes cannot be emailed', () => {
    const { password } = showCreate(undefined, REQUIRED);
    expect(screen.queryByLabelText(C.NAME)).toBeNull();
    expect(described(password())).toBe(C.PASSWORD_HINT);
  });

  it('lets a browser fill in the name, and a password manager keep the right pair', () => {
    const { name, password } = showCreate();
    expect(name().autocomplete).toBe('name');
    expect(password().type).toBe('password');
    expect(password().autocomplete).toBe('new-password');
    const user = document.querySelector<HTMLInputElement>('input[autocomplete="username"]');
    expect(user?.value).toBe(INVITE.email);
    expect(user?.closest('form')).toBe(password().form);
  });

  it('keeps the password out of the address when a browser sends the form before the page is ready', () => {
    const { password } = showCreate();
    expect(password().form?.method).toBe('post');
    expect(password().name).toBe('');
  });

  it('shows and hides what was typed', async () => {
    const { user, fill, password } = showCreate();
    await fill(TYPED);
    await user.click(screen.getByRole('button', { name: `${C.SHOW} password` }));
    expect([password().type, password().value]).toEqual(['text', TYPED]);
    await user.click(screen.getByRole('button', { name: `${C.HIDE} password` }));
    expect(password().type).toBe('password');
  });
});

describe('what is checked before anything is sent', () => {
  it('asks for a name, and goes there', async () => {
    const { send, name, password, join } = showCreate();
    await send();
    expect(described(name())).toContain(C.NAME_PROBLEMS.empty);
    expect(name().getAttribute('aria-invalid')).toBe('true');
    expect(password().getAttribute('aria-invalid')).toBeNull();
    expect(document.activeElement).toBe(name());
    expect(join).not.toHaveBeenCalled();
  });

  it('asks for a password where one is needed', async () => {
    const { send, password, join } = showCreate(undefined, REQUIRED);
    await send();
    expect(described(password())).toContain(C.PASSWORD_PROBLEMS.empty);
    expect(document.activeElement).toBe(password());
    expect(join).not.toHaveBeenCalled();
  });

  it('says a short password is short, once, until it is typed in again', async () => {
    const { user, fill, send, password, join } = showCreate();
    await fill('short');
    await send();
    expect(described(password())).toBe(C.PASSWORD_PROBLEMS.short);
    expect(screen.getAllByText(C.PASSWORD_HINT)).toHaveLength(1);
    expect(join).not.toHaveBeenCalled();
    await user.type(password(), 'd');
    expect(password().getAttribute('aria-invalid')).toBeNull();
  });
});

describe('sending it', () => {
  it('sends it once, as typed, by Enter as well as by the button', async () => {
    const { user, fill, join } = showCreate({ kind: 'refused', message: null });
    await fill(` ${TYPED} `);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1));
    expect(join).toHaveBeenCalledWith({ name: NAME, password: ` ${TYPED} ` });
  });

  it('takes an empty password for none', async () => {
    const { user, name, send, join } = showCreate({ kind: 'wait' });
    await user.type(name(), NAME);
    await send();
    await waitFor(() => expect(join).toHaveBeenCalledWith({ name: NAME, password: '' }));
  });

  it('shows it is busy, and takes no second send meanwhile', async () => {
    const { user, fill, send, join } = showCreate();
    join.mockImplementation(() => new Promise(() => undefined));
    await fill(TYPED);
    await send();
    const button = screen.getByRole('button', { name: C.CREATING });
    expect(button.getAttribute('aria-busy')).toBe('true');
    await user.click(button);
    await user.keyboard('{Enter}');
    expect(join).toHaveBeenCalledTimes(1);
  });

  it('holds both fields as sent until the answer, so a refusal is about what they show', async () => {
    const { user, fill, send, name, password, join } = showCreate();
    let answer: (result: PasswordResult) => void = () => undefined;
    join.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await fill(TYPED);
    await send();
    await user.type(password(), 'x');
    expect(password().value).toBe(TYPED);
    expect([name().readOnly, password().readOnly]).toEqual([true, true]);

    answer({ kind: 'refused', message: null });
    await waitFor(() => expect(password().getAttribute('aria-invalid')).toBe('true'));
    await user.type(password(), 'x');
    expect(password().value).toBe(`${TYPED}x`);
  });
});
