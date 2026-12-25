import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { signUpStatus } from '../../../_api/company-sign-up';
import { firstAdminState, type FirstAdminAnswer } from '../../../_api/first-admin';
import { loadMe } from '../../../_api/me';
import { signInPage } from '../../_entry/state-screen';
import SignUpPage from '../../sign-up/page';
import { FIRST_ADMIN_COPY as C } from '../copy';
import { FirstAdmin } from '../FirstAdmin';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/company-sign-up', () => ({ signUpStatus: vi.fn() }));
vi.mock('../../../_auth/kept-sign-in-ways', () => ({
  keptSignInWays: vi.fn(async () => ({ kind: 'unknown' })),
}));
vi.mock('../../../_api/first-admin', async (original) => ({
  ...(await original<object>()),
  firstAdminState: vi.fn(),
}));

const TYPED = {
  'First name': 'Ada',
  'Last name': 'Alder',
  'Work email': 'ada@example.test',
  Password: 'correct horse battery',
};
const BRAND = { name: 'Your LMS', picture: null };
const submitted = vi.fn();

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label, { exact: false });
const passwordField = () => document.querySelector<HTMLInputElement>('input[name="password"]')!;

function open(answer: FirstAdminAnswer = { kind: 'created' }) {
  const create = vi.fn(async () => answer);
  renderInTheme(
    <FirstAdmin state="open" brand={BRAND} signInPath="/auth/sign-in" create={create} />,
  );
  return create;
}

async function fill(changes: Partial<typeof TYPED> = {}) {
  for (const [label, value] of Object.entries({ ...TYPED, ...changes })) {
    const input = label === 'Password' ? passwordField() : field(label);
    fireEvent.change(input, { target: { value } });
  }
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: C.create }));
  });
}

beforeEach(() => {
  resetNavigation('/admin');
  submitted.mockClear();
  HTMLFormElement.prototype.requestSubmit = submitted;
});
afterEach(cleanup);

describe('creating the first admin account', () => {
  it('sends what was typed, then goes on to sign in and to setup', async () => {
    const create = open();
    await fill();

    expect(create).toHaveBeenCalledWith({
      firstName: 'Ada',
      lastName: 'Alder',
      email: 'ada@example.test',
      password: 'correct horse battery',
    });
    expect(document.activeElement?.textContent).toBe(C.created);
    const form = screen.getByRole<HTMLButtonElement>('button', { name: C.signIn }).form!;
    expect(form.getAttribute('action')).toBe('/auth/sign-in');
    expect(Object.fromEntries(new FormData(form))).toEqual({
      returnTo: '/admin/setup',
      email: 'ada@example.test',
    });
    expect(submitted).toHaveBeenCalledTimes(1);
  });

  it('says what is wrong under each field, and asks nobody', async () => {
    const create = open();
    await fill({ 'First name': ' ', 'Work email': 'ada', Password: 'short' });
    expect(create).not.toHaveBeenCalled();
    expect(screen.getByText(C.problems.firstName)).toBeTruthy();
    expect(screen.getByText(C.problems.email)).toBeTruthy();
    expect(screen.getAllByText(C.problems.password)).toHaveLength(1);
    expect(screen.queryByText(C.problems.lastName)).toBeNull();
    expect((document.activeElement as HTMLInputElement).name).toBe('firstName');
  });

  it("shows the sign-in server's own rule for a password, and keeps what was typed", async () => {
    open({ kind: 'refused', fields: { password: 'At least one digit.' } });
    await fill();
    expect(screen.getByText('At least one digit.')).toBeTruthy();
    expect(field('Work email').value).toBe('ada@example.test');
    expect(document.activeElement).toBe(passwordField());
  });

  it("sends the code of the install's link along", async () => {
    window.location.hash = '#setup=abc123';
    const create = open();
    await fill();
    window.location.hash = '';
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ code: 'abc123' }));
  });

  it('says that the link is needed when the install wants its code', async () => {
    open({ kind: 'no_code' });
    await fill();
    expect(screen.getByRole('alert').textContent).toBe(C.noCode);
    expect(field('Work email').value).toBe('ada@example.test');
  });

  it.each(['wait', 'unavailable'] as const)('can be sent again after "%s"', async (kind) => {
    const create = open({ kind });
    await fill();
    expect(screen.getByRole('alert').textContent).toBe(C[kind]);
    await fill();
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('sends someone who came too late to sign in, without going there by itself', async () => {
    open({ kind: 'too_late' });
    await fill();
    expect(screen.getByText(C.tooLate)).toBeTruthy();
    expect(submitted).not.toHaveBeenCalled();
  });

  it('shows and hides the password', () => {
    open();
    expect(passwordField().type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordField().type).toBe('text');
  });
});

describe('where it stands in for sign-in', () => {
  const pages = [
    ['the admin sign-in', () => signInPage(false)],
    ['the learner sign-in', () => signInPage(true)],
    ['sign-up', () => SignUpPage()],
  ] as const;

  beforeEach(() => {
    vi.mocked(loadMe).mockResolvedValue({ kind: 'signed_out' });
    vi.mocked(signUpStatus).mockResolvedValue({
      ok: false,
      failure: { code: 'not_found', status: 404, requestId: null },
    });
  });

  it.each(pages)('is shown on %s of a new install', async (_name, page) => {
    vi.mocked(firstAdminState).mockResolvedValue('open');
    await act(async () => void renderInTheme(await page()));
    expect(screen.getByRole('button', { name: C.create })).toBeTruthy();
  });

  it('comes before company sign-up, which is for later', async () => {
    vi.mocked(firstAdminState).mockResolvedValue('open');
    vi.mocked(signUpStatus).mockResolvedValue({
      ok: true,
      data: { enabled: true, passwordRequired: false },
    });
    await act(async () => void renderInTheme(await SignUpPage()));
    expect(screen.getByRole('button', { name: C.create })).toBeTruthy();
  });

  it.each(pages)('says on %s how to open it again', async (_name, page) => {
    vi.mocked(firstAdminState).mockResolvedValue('closed');
    await act(async () => void renderInTheme(await page()));
    expect(screen.getByText(C.closed)).toBeTruthy();
    expect(screen.queryByText(C.lead)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each(pages)('is not shown on %s once there is an admin', async (_name, page) => {
    vi.mocked(firstAdminState).mockResolvedValue('done');
    await act(async () => void renderInTheme(await page()));
    expect(screen.queryByText(C.cardTitle)).toBeNull();
    expect(screen.getAllByRole('button').length).toBeGreaterThan(0);
  });
});
