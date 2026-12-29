import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import type { OpenedInvite } from '../../../_api/open-invite';
import type { EntryBrand } from '../../../admin/_entry/BrandName';
import * as C from '../copy';
import { InviteScreen } from '../InviteScreen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const OPEN: OpenedInvite = {
  kind: 'open',
  invite: { organisationName: 'Northwind School', email: 'ana@example.com', landing: '/admin' },
};
const BRAND = { name: 'Northwind LMS', picture: null };
const show = (opened: OpenedInvite, brand: EntryBrand = BRAND) =>
  renderInTheme(
    <InviteScreen opened={opened} brand={brand} signInPath="/auth/sign-in" join={vi.fn()} />,
  );
const hidden = (name: string) =>
  document.querySelector<HTMLInputElement>(`input[type="hidden"][name="${name}"]`)?.value;

afterEach(cleanup);

describe('the page behind an invite link that works', () => {
  it('says who is invited into what, under one heading', () => {
    show(OPEN);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      C.joinTitle('Northwind School'),
    );
    expect(screen.getByText('ana@example.com')).toBeTruthy();
  });

  it('has one button, which goes on without any script, and keeps the email out of the address', () => {
    show(OPEN);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.textContent).toBe(C.CONTINUE);
    expect(buttons[0]?.getAttribute('type')).toBe('submit');
    const form = buttons[0]?.closest('form');
    expect(form?.getAttribute('action')).toBe('/auth/sign-in');
    expect(form?.getAttribute('method')).toBe('post');
  });

  it('sends the page to land on and the email as a hint', () => {
    show(OPEN);
    expect(hidden('returnTo')).toBe('/admin');
    expect(hidden('email')).toBe('ana@example.com');
  });

  it('says whose invite it is, so that the sign-in pages keep that look', () => {
    show({ kind: 'open', invite: { ...OPEN.invite, company: 'northwind' } });
    expect(hidden('company')).toBe('northwind');
    cleanup();
    show(OPEN);
    expect(hidden('company')).toBeUndefined();
  });

  it('lands a learner on their own page', () => {
    show({ kind: 'open', invite: { ...OPEN.invite, landing: '/' } });
    expect(hidden('returnTo')).toBe('/learner');
  });
});

describe('an install that makes no accounts, or an account that has its password', () => {
  it.each(['ready', 'none'] as const)(
    'shows the page as it was when the account is "%s"',
    (account) => {
      show({ kind: 'open', invite: { ...OPEN.invite, account } });
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        C.joinTitle('Northwind School'),
      );
      expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
        C.CONTINUE,
      ]);
      expect(document.querySelector('input[type="password"]')).toBeNull();
      expect(hidden('returnTo')).toBe('/admin');
      expect(hidden('email')).toBe('ana@example.com');
    },
  );

  it('asks for a first password only when the account needs one', () => {
    show({ kind: 'open', invite: { ...OPEN.invite, account: 'needs_password' } });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      C.joinTitle('Northwind School'),
    );
    expect(document.querySelectorAll('input[type="password"]')).toHaveLength(1);
  });
});

describe('a link the person already came in through', () => {
  it('says they have joined, not that the link is invalid', () => {
    show({ kind: 'joined' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(C.JOINED);
    expect(screen.getByText(C.JOINED_NOTE)).toBeTruthy();
    expect(screen.queryByText(C.ASK_ADMIN)).toBeNull();
  });

  it('has one button, which goes to sign-in without any script', () => {
    show({ kind: 'joined' });
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual([C.SIGN_IN]);
    const form = buttons[0]?.closest('form');
    expect(form?.getAttribute('action')).toBe('/auth/sign-in');
    expect(form?.getAttribute('method')).toBe('get');
    expect(hidden('returnTo')).toBe('/');
    expect(hidden('email')).toBeUndefined();
  });
});

describe('a link that does not work', () => {
  it('says one thing, whatever became of it, and what to do', () => {
    show({ kind: 'invalid' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(C.NOT_VALID);
    expect(screen.getByText(C.ASK_ADMIN)).toBeTruthy();
    // Someone who joined long ago may still open the old email.
    expect(screen.getByRole('button').textContent).toBe(C.SIGN_IN);
    expect(hidden('email')).toBeUndefined();
  });
});

describe('a link that could not be checked', () => {
  it('does not call it invalid, and offers to try again', () => {
    show({ kind: 'unavailable' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(C.NOT_CHECKED);
    expect(screen.queryByText(C.ASK_ADMIN)).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('whose page it is', () => {
  it.each([
    ['works', OPEN],
    ['does not work', { kind: 'invalid' }],
    ['was used', { kind: 'joined' }],
    ['could not be checked', { kind: 'unavailable' }],
  ] as const)("shows the company's own logo and photo for a link that %s", (_what, opened) => {
    const photo = '/learner-api/companies/harbour/sign-in?v=1';
    show(opened, { name: 'Harbour', picture: '/logo.png', photo });
    expect(screen.getByRole('img', { name: 'Harbour' }).getAttribute('src')).toBe('/logo.png');
    expect(screen.getByRole('main').getAttribute('style')).toContain(photo);
  });
});
