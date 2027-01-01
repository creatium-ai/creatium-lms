import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../test/me';
import { request as jar, resetRequest } from '../../../../test/next-headers';
import { renderInTheme } from '../../../../test/render';
import { fetchMe, type Me } from '../../../_api/me';
import AskFirstPage from '../[sharedId]/ask/page';

vi.mock('next/headers', async () => (await import('../../../../test/next-headers')).headersMock);
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
}));
vi.mock('../../../_api/me', () => ({ fetchMe: vi.fn() }));

const SHARED = '7c1d2a52-8f0e-4d5e-9a57-2f1f8f0c0a77';
const COURSE = '8d2e3b63-9f1f-4e6f-8b68-3a2a9a1d1b88';
const AT = `/auth/lti/${SHARED}`;
const WAITING = { lms_visit_waiting: `${COURSE}.olv_new` };
const HERE = { lms_access_token: 'here' };
const context = () => ({ params: Promise.resolve({ sharedId: SHARED }) });
const signedIn = (here: Me) =>
  vi.mocked(fetchMe).mockImplementation(({ token }) => {
    const me = token === 'here' ? here : { ...personWith(), id: 'v1', onlyCourse: COURSE };
    return Promise.resolve({ kind: 'ok', me });
  });

beforeEach(() => {
  resetRequest();
  signedIn(personWith('admin'));
});
afterEach(cleanup);

describe('the question', () => {
  const open = async () => renderInTheme(await AskFirstPage(context()));

  it('says who is signed in, and lets them choose', async () => {
    jar.cookies = { ...WAITING, ...HERE };
    await open();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Someone Example is signed in here',
    );
    const choose = screen.getByRole('button', { name: 'Sign out and open the course' });
    expect(choose.closest('form')?.getAttribute('action')).toBe(`${AT}/continue`);
    expect(screen.getByRole('button', { name: 'Stay signed in' })).toBeTruthy();
  });

  it('says somebody where there is no name', async () => {
    jar.cookies = { ...WAITING, ...HERE };
    signedIn({ ...personWith(), id: 'v2', displayName: null, onlyCourse: COURSE });
    await open();
    expect(screen.getByRole('heading').textContent).toBe('Somebody is signed in here');
  });

  it('is not asked when there is nothing to ask', async () => {
    jar.cookies = { ...WAITING };
    await expect(AskFirstPage(context())).rejects.toThrow(`to ${AT}/continue`);
    jar.cookies = { ...HERE };
    await expect(AskFirstPage(context())).rejects.toThrow('to /auth/problem?reason=other_lms');
  });
});
