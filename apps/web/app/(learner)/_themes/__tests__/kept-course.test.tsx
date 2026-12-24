import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { THEMES } from '../index';
import type { LearnerTheme } from '../types';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const frameOf = ({ Shell }: LearnerTheme) => (
  <Shell
    person={{ name: 'Asha', hasAdminAccess: false }}
    brand={{ logo: 'Example', picture: null, owner: 'Example' }}
    look={null}
    background={null}
    signOutPath={null}
  >
    <p>A page</p>
  </Shell>
);
const hrefOf = (name: string) => screen.getByRole('link', { name }).getAttribute('href');

beforeEach(() => resetNavigation('/learner'));
afterEach(cleanup);

it.each(THEMES)('$name has plain links before a course is picked', (theme) => {
  renderInTheme(frameOf(theme));
  expect([hrefOf('Home'), hrefOf('Courses')]).toEqual(['/learner', '/courses']);
});

it.each(THEMES)('$name goes back to the picked course, also from another page', (theme) => {
  navigation.search = 'course=c1';
  const { rerender } = renderInTheme(frameOf(theme));
  resetNavigation('/analytics');
  rerender(frameOf(theme));
  expect([hrefOf('Home'), hrefOf('Courses')]).toEqual(['/learner?course=c1', '/courses?course=c1']);
  expect(hrefOf('Example')).toBe('/learner?course=c1');
});
