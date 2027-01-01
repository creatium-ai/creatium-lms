import { cleanup, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith, signedInAs } from '../../../test/me';
import { resetRequest } from '../../../test/next-headers';
import { navigation, resetNavigation } from '../../../test/next-navigation';
import { renderInTheme } from '../../../test/render';
import { learnerNotFoundPage, learnerPage } from '../../(learner)/_guard/learner-page';
import LearnerLayout from '../../(learner)/layout';
import { loadMe } from '../../_api/me';
import AdminShellLayout from '../../admin/(shell)/layout';
import { adminNotFoundPage, adminPage, adminSectionPage } from '../../admin/_guard/admin-page';
import { openPolicy } from '../open-policy';

vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../test/next-headers')).headersMock);
vi.mock('../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../open-policy', () => ({ openPolicy: vi.fn() }));
vi.mock('../accept-action', () => ({ acceptPolicyAction: vi.fn() }));

const SECRET = 'the page body';
const POLICY = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Code of conduct',
  version: 1,
  content: { kind: 'text' as const, text: 'Be kind.' },
  left: 1,
};
const headings = () => screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent);
const body = () => <h1>{SECRET}</h1>;
const GATE = ['Please read and accept'];

beforeEach(() => {
  resetNavigation();
  resetRequest();
  window.scrollTo = vi.fn();
  vi.mocked(loadMe).mockReset().mockResolvedValue(signedInAs('admin'));
  vi.mocked(openPolicy).mockReset().mockResolvedValue(POLICY);
});
afterEach(cleanup);

describe('with a policy to accept', () => {
  it.each([
    ['a learner page', (render: () => ReactNode) => learnerPage(render)({})],
    ['a page of the admin area', (render: () => ReactNode) => adminPage('people', render)()],
    [
      'a section of the admin area',
      (render: () => ReactNode) => adminSectionPage('settings', render)(),
    ],
  ])('%s is not even read', async (_name, open) => {
    const render = vi.fn(body);
    renderInTheme(await open(render));
    expect(headings()).toEqual(GATE);
    expect(render).not.toHaveBeenCalled();
    // An older frame is still around it, so the whole page is asked for again.
    expect(navigation.refresh).toHaveBeenCalled();
  });

  it('an address nothing lives at asks as well', async () => {
    renderInTheme(await learnerNotFoundPage()({}));
    expect(headings()).toEqual(GATE);
    cleanup();
    renderInTheme(await adminNotFoundPage()());
    expect(headings()).toEqual(GATE);
  });

  it('the learner frame has the policy and no menu', async () => {
    renderInTheme(await LearnerLayout({ children: body() }));
    expect(headings()).toEqual(GATE);
    expect(screen.queryByText(SECRET)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Courses' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
  });

  it('the admin frame has the policy and no menu', async () => {
    renderInTheme(await AdminShellLayout({ children: body() }));
    expect(headings()).toEqual(GATE);
    expect(screen.queryByText(SECRET)).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Admin' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Accept' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
  });
});

describe('with nothing to accept', () => {
  beforeEach(() => vi.mocked(openPolicy).mockResolvedValue(null));

  it('the learner page and its menu are as they were', async () => {
    renderInTheme(await LearnerLayout({ children: await learnerPage(body)({}) }));
    expect(headings()).toEqual([SECRET]);
    expect(screen.getAllByRole('link', { name: 'Courses' }).length).toBeGreaterThan(0);
  });

  it('the admin page and its menu are as they were', async () => {
    renderInTheme(await AdminShellLayout({ children: await adminPage('people', body)() }));
    expect(headings()).toEqual([SECRET]);
    expect(screen.getByRole('navigation', { name: 'Admin' })).toBeTruthy();
  });
});

it('asks for nobody who is not signed in', async () => {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'deactivated' });
  renderInTheme(await learnerPage(body)({}));
  cleanup();
  renderInTheme(await adminPage('people', body)());
  expect(openPolicy).not.toHaveBeenCalled();
});

it('asks about the person who is signed in', async () => {
  await learnerPage(body)({});
  expect(openPolicy).toHaveBeenCalledWith(personWith('admin'));
});
