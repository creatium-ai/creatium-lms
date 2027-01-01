import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { aPerson } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { assignTitle, personJob } from '../../../organisation/_actions/jobs';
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
vi.mock('../load-own-fields', () => ({ loadOwnFields: () => null }));
vi.mock('../person-groups', () => ({ loadPersonGroups: () => null }));
vi.mock('../person-courses', () => ({ loadPersonCourses: () => null }));
vi.mock('../prior-learning', () => ({ loadPriorLearning: () => null }));
vi.mock('../skill-evidence', () => ({ loadSkillEvidence: () => null }));
vi.mock('../skill-plans', () => ({ loadSkillPlans: () => null }));
vi.mock('../../../organisation/_actions/jobs', () => ({
  personJob: vi.fn(),
  assignTitle: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('lets an admin clear but not replace a manual title after deactivation', async () => {
  const user = userEvent.setup();
  const person = aPerson({ status: 'deactivated', deactivatedAt: new Date().toISOString() });
  const title = { id: crypto.randomUUID(), name: 'Writer', manual: true };
  vi.mocked(loadPersonView).mockResolvedValue({ kind: 'person', person });
  vi.mocked(personJob).mockResolvedValue({
    ok: true,
    data: { title, skills: [], nextCursor: null },
  });
  vi.mocked(assignTitle).mockResolvedValue({ ok: true, data: { saved: true } });
  vi.stubGlobal('fetch', vi.fn());
  renderInTheme(<>{await Page({ params: Promise.resolve({ id: person.id }) })}</>);
  expect(screen.queryByText('Skills')).toBeNull();
  await user.click(screen.getByText('Change'));
  await user.click(screen.getByRole('combobox'));
  expect(fetch).not.toHaveBeenCalled();
  expect(screen.getAllByRole('option')).toHaveLength(2);
  await user.click(screen.getByRole('option', { name: 'None' }));
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(assignTitle).toHaveBeenCalledWith(person.id, null, title.id);
});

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
