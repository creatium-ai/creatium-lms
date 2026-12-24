import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import type { SignInWays } from '../../../../../../_auth/sign-in-ways';
import { AddWay } from '../AddWay';
import { ProvidersCard } from '../ProvidersCard';

afterEach(cleanup);

const GOOGLE = { alias: 'google', label: 'Sign in with Google' };

describe('the ways to sign in', () => {
  const card = () => within(screen.getByRole('region', { name: 'Ways to sign in' }));
  const rows = () => card().queryAllByRole('listitem');
  const toggle = () => screen.getByRole('button', { name: /^Ways to sign in/ });
  const show = (ways: SignInWays) => {
    renderInTheme(<ProvidersCard ways={ways} />);
    if (toggle().getAttribute('aria-expanded') === 'false') {
      fireEvent.click(toggle());
    }
  };

  it('lists the password first, then each provider as its button reads, and that each is on', () => {
    show({ kind: 'known', password: true, providers: [GOOGLE] });
    expect(rows()).toHaveLength(2);
    expect(rows()[0]?.textContent).toContain('Email and password');
    expect(rows()[1]?.textContent).toBe('Sign in with GoogleOn');
  });

  it('says on the closed row how many there are', () => {
    renderInTheme(<ProvidersCard ways={{ kind: 'known', password: true, providers: [GOOGLE] }} />);
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(toggle().textContent).toBe('Ways to sign in2 on');
  });

  it('leaves the password out when the page does not ask for one', () => {
    show({ kind: 'known', password: false, providers: [GOOGLE] });
    expect(rows()).toHaveLength(1);
    expect(card().queryByText('Email and password')).toBeNull();
  });

  it('shows no list when it could not be read, and does not call sign-in broken', () => {
    renderInTheme(<ProvidersCard ways={{ kind: 'unknown' }} />);
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(rows()).toHaveLength(0);
    expect(card().getByText(/could not be read .* does not mean sign-in is down/)).toBeTruthy();
  });

  it('has nothing to switch or press: the ways are changed in Keycloak', () => {
    show({ kind: 'known', password: true, providers: [GOOGLE] });
    for (const role of ['switch', 'checkbox', 'combobox']) {
      expect(card().queryByRole(role)).toBeNull();
    }
    expect(card().getAllByRole('button')).toEqual([toggle()]);
  });
});

describe('the row that says how to add a way to sign in', () => {
  const show = (ways: SignInWays) => {
    renderInTheme(<AddWay ways={ways} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add Google, Microsoft or Okta' }));
  };
  const notes = () => screen.getAllByRole('listitem').map((row) => row.textContent);

  it('says where they are changed and links the guide, also when the list is unknown', () => {
    show({ kind: 'unknown' });
    expect(screen.getByText(/identity provider \(Keycloak\), not in the LMS/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Google, Microsoft Entra or Okta/ })).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('gives the short name of each provider, which a group mapping needs', () => {
    show({ kind: 'known', password: true, providers: [GOOGLE] });
    expect(notes()).toEqual([
      expect.stringMatching(/^Email and password/),
      'Sign in with GoogleShort name: google',
    ]);
  });

  it('says so when everyone goes straight to one provider', () => {
    show({ kind: 'known', password: false, providers: [{ alias: 'work-sso', label: null }] });
    expect(notes()).toEqual([expect.stringMatching(/^work-sso.*goes straight here/)]);
  });
});
