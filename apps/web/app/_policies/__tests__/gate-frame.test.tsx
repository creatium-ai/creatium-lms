import { cleanup, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../test/me';
import { resetRequest } from '../../../test/next-headers';
import { renderInTheme } from '../../../test/render';
import { loadCoach } from '../../(learner)/_home/coach';
import LearnerLayout from '../../(learner)/layout';
import { loadMe } from '../../_api/me';
import { openPolicy } from '../open-policy';

vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../test/next-headers')).headersMock);
vi.mock('../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../open-policy', () => ({ openPolicy: vi.fn() }));
vi.mock('../PolicyScreen', () => ({ LearnerPolicy: () => <p>the policy</p> }));
vi.mock('../../(learner)/_home/coach', () => ({ loadCoach: vi.fn() }));

/** What the frame of a look is given to draw beside the page. */
const given = vi.fn();
vi.mock('../../(learner)/_themes/current', () => ({
  currentTheme: () =>
    Promise.resolve({
      ...{ id: 'paper', ground: 'light', picture: null },
      Shell: ({ children, ...beside }: { children: ReactNode }) => {
        given(beside);
        return <main>{children}</main>;
      },
    }),
}));

const COACH = { name: 'Mia', image: null };
const beside = () => given.mock.calls.at(-1)?.[0] as Record<'person' | 'coach' | 'phone', unknown>;

beforeEach(() => {
  resetRequest();
  given.mockReset();
  vi.mocked(loadMe).mockResolvedValue(signedInAs());
  vi.mocked(loadCoach).mockResolvedValue(COACH as never);
});
afterEach(cleanup);

it('has no coach, no phone code and no menu beside a policy that is to be accepted', async () => {
  vi.mocked(openPolicy).mockResolvedValue({ id: 'one' } as never);
  renderInTheme(await LearnerLayout({ children: <p>the page</p> }));
  expect(screen.getByText('the policy')).toBeTruthy();
  expect(beside()).toMatchObject({ person: null, coach: null });
  expect(beside().phone).toBeUndefined();
});

it('has all three once there is nothing to accept', async () => {
  vi.mocked(openPolicy).mockResolvedValue(null);
  renderInTheme(await LearnerLayout({ children: <p>the page</p> }));
  expect(screen.getByText('the page')).toBeTruthy();
  expect(beside()).toMatchObject({ coach: COACH, person: expect.any(Object) });
  expect(beside().phone).toBeTruthy();
});
