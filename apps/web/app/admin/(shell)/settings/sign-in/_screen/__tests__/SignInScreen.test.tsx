import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { aMapping, aToken } from '../../../../../../../test/sign-in';
import type { SignInView } from '../../_state/load';
import { SignInScreen } from '../SignInScreen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({}));

const MAPPINGS: SignInView['mappings'] = {
  roles: ['admin'],
  rows: { kind: 'list', items: [{ ...aMapping(), unitName: null }] },
};
const WAYS: SignInView['ways'] = { kind: 'known', password: true, providers: [] };
const SYNC: SignInView['sync'] = {
  address: 'https://lms.example.org/scim/v2',
  tokens: { kind: 'list', items: [aToken()] },
};

function open(parts: Omit<SignInView, 'ways'>) {
  const view = { ways: WAYS, ...parts };
  return renderInTheme(<SignInScreen title="Sign-in" view={view} />);
}
const cardNames = () =>
  screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);

afterEach(cleanup);

describe('the sign-in settings screen', () => {
  it('is headed by its name, with its place in Settings above it', () => {
    open({ mappings: MAPPINGS, sync: SYNC });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sign-in');
    expect(screen.getByText('Settings · Sign-in')).toBeTruthy();
  });

  it('draws the three cards for a person who may use them all', () => {
    open({ mappings: MAPPINGS, sync: SYNC });
    expect(cardNames()).toEqual(['Ways to sign in', 'Groups to roles', 'Account sync (SCIM)']);
    expect(screen.getAllByRole('region')).toHaveLength(3);
  });

  it('leaves out the groups for a person who may not manage roles', () => {
    open({ mappings: null, sync: SYNC });
    expect(cardNames()).toEqual(['Ways to sign in', 'Account sync (SCIM)']);
  });

  it('leaves out account sync for a person who may not manage the platform', () => {
    open({ mappings: MAPPINGS, sync: null });
    expect(cardNames()).toEqual(['Ways to sign in', 'Groups to roles']);
  });
});
