import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import type { Coach, LearnerHome } from '../../../_home/model';
import { paper } from '..';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);

const COACH: Coach = { name: 'Ada', image: null, href: 'https://coach.example.org' };
const HOME: LearnerHome = {
  coach: null,
  skills: [],
  totals: null,
  courses: [],
  hasMore: false,
  hasFinishedAll: false,
  active: null,
};
const { Courses, Home, Shell } = paper;
const PAGES = {
  '/learner': (coach: Coach | null) => <Home home={{ ...HOME, coach }} />,
  '/courses': () => <Courses first={{ items: [], nextCursor: null }} />,
};

const title = () => screen.getByRole('heading', { level: 2 }).textContent;
const talk = () => screen.queryByRole('button', { name: 'Talk to your coach' });
const toAdmin = () => screen.queryByRole('link', { name: 'Open the admin area' });

describe.each(['/learner', '/courses'] as const)('%s with no courses', (path) => {
  function show(coach: Coach | null = null, hasAdminAccess = false, name = 'Li Wei'): void {
    renderInTheme(
      <Shell
        person={{ name, hasAdminAccess }}
        brand={{ logo: 'Example', picture: null, owner: 'Example' }}
        look={null}
        background={null}
        signOutPath={null}
        coach={coach}
      >
        {PAGES[path](coach)}
      </Shell>,
    );
  }

  beforeEach(() => resetNavigation(path));
  afterEach(cleanup);

  it('says welcome and what will show here, and offers nothing that is not there', () => {
    show();
    expect(title()).toBe('Welcome, Li');
    expect(screen.getByText('Your courses will show up here.')).toBeTruthy();
    expect([talk(), toAdmin()]).toEqual([null, null]);
  });

  it('says only welcome to someone who goes by their email', () => {
    show(null, false, 'li.wei@example.org');
    expect(title()).toBe('Welcome');
  });

  it('tells nobody of the places for courses, which hold nothing yet', () => {
    show();
    expect(screen.getByText('Your courses').closest('[aria-hidden="true"]')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Your courses' })).toBeNull();
  });

  it('offers the coach once one is connected, and only once', () => {
    show(COACH);
    expect(talk()).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Your coach' })).toBeNull();
  });

  it('offers no coach that is not connected yet', () => {
    show({ ...COACH, href: null });
    expect(talk()).toBeNull();
    expect(screen.queryByText('Not connected yet')).toBeNull();
  });

  it('leads an admin to the admin area', () => {
    show(COACH, true);
    expect(talk()).toBeTruthy();
    expect(toAdmin()?.getAttribute('href')).toBe('/admin');
  });
});
