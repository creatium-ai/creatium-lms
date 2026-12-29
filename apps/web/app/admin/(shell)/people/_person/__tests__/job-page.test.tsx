import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { aPerson } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { personJob } from '../../../organisation/_actions/jobs';
import Page from '../../[id]/page';
import { loadPersonView } from '../load';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../../_guard/admin-page', () => ({
  adminTitle: () => undefined,
  adminPage:
    (_key: string, render: (context: unknown, props: unknown) => unknown) => (props: unknown) =>
      render({ me: personWith('admin') }, props),
}));
vi.mock('../load', () => ({ loadPersonView: vi.fn() }));
vi.mock('../team-roles', () => ({ loadTeamRoles: () => null }));
vi.mock('../person-groups', () => ({ loadPersonGroups: () => null }));
vi.mock('../person-courses', () => ({ loadPersonCourses: () => null }));
vi.mock('../../../organisation/_actions/jobs', () => ({ personJob: vi.fn() }));
afterEach(cleanup);

it.each(['not_found', 'available'] as const)(
  'hides job details for a deactivated person (%s)',
  async (result) => {
    const person = aPerson({ status: 'deactivated', deactivatedAt: new Date().toISOString() });
    vi.mocked(loadPersonView).mockResolvedValue({ kind: 'person', person });
    vi.mocked(personJob).mockResolvedValue(
      result === 'not_found'
        ? { ok: false, kind: result }
        : { ok: true, data: { title: null, skills: [], nextCursor: null } },
    );
    renderInTheme(<>{await Page({ params: Promise.resolve({ id: person.id }) })}</>);
    expect(screen.getByText(person.email)).toBeTruthy();
    expect(screen.queryByText(/Could not load job title/)).toBeNull();
    expect(screen.queryByText('Job title')).toBeNull();
    expect(screen.queryByText('Skills')).toBeNull();
  },
);

it('still reports a failed job read for an active person', async () => {
  const person = aPerson();
  vi.mocked(loadPersonView).mockResolvedValue({ kind: 'person', person });
  vi.mocked(personJob).mockResolvedValue({ ok: false, kind: 'error', requestId: null });
  renderInTheme(<>{await Page({ params: Promise.resolve({ id: person.id }) })}</>);
  expect(screen.getByText(/Could not load job title/)).toBeTruthy();
});
