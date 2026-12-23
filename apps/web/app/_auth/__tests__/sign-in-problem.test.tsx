import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../test/next-navigation';
import { renderInTheme } from '../../../test/render';
import SignInProblemPage from '../../auth/problem/page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);

afterEach(cleanup);

it('includes the retry reference in the sign-in form even before JavaScript takes over', async () => {
  resetNavigation('/auth/problem');
  const searchParams = Promise.resolve({ reason: 'failed', retry: 'one-tab' });
  renderInTheme(await SignInProblemPage({ searchParams }));
  const form = screen.getByRole('button', { name: 'Sign in' }).closest('form')!;
  expect(form.getAttribute('action')).toBe('/auth/sign-in');
  const returnTo = () => new FormData(form).get('returnTo');
  expect(returnTo()).toBe('/auth/problem?reason=failed&retry=one-tab');
  fireEvent.submit(form);
  expect(returnTo()).toBe('/auth/problem?reason=failed&retry=one-tab');
});
