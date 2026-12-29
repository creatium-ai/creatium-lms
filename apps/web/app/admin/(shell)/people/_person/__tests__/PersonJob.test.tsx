import type { PersonJob } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { aPerson } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { assignTitle } from '../../../organisation/_actions/jobs';
import { PersonScreen } from '../PersonScreen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../organisation/_actions/jobs', () => ({ assignTitle: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const title = { id: crypto.randomUUID(), manual: true, name: 'Writer' };
const person = aPerson();
const skill = (level: number | null, target: number | null) => ({
  name: crypto.randomUUID(),
  skillId: crypto.randomUUID(),
  level,
  target,
});
function show(job: PersonJob | 'error') {
  renderInTheme(
    <PersonScreen
      viewer={personWith('admin')}
      view={{ kind: 'person', person }}
      added={false}
      job={job}
      courses={{ kind: 'given', courses: [], more: false }}
    />,
  );
}
it('shows courses, skills and job title before roles on a phone and protects synced titles', () => {
  show({
    title: { ...title, manual: false },
    more: false,
    skills: [skill(4, 3), skill(2, 4), skill(null, 4), skill(1, null)],
  });
  const names = ['Courses', 'Skills', 'Job title', 'Roles'];
  expect(
    screen
      .getAllByRole('heading')
      .map((h) => h.textContent)
      .filter((name) => names.includes(name ?? '')),
  ).toEqual(names);
  for (const text of ['On target', 'Level 2, needs 4', 'Not checked yet', 'Level 1', 'Synced']) {
    expect(screen.getByText(text)).toBeTruthy();
  }
  expect(screen.queryByText('Change')).toBeNull();
});
it('hides empty skills without a title and shows a failed read', () => {
  show({ title: null, skills: [], more: false });
  expect(screen.queryByText('Skills')).toBeNull();
  expect(screen.getByText('Change')).toBeTruthy();
  cleanup();
  show('error');
  expect(screen.getByText(/Could not load job title/)).toBeTruthy();
});
it('can clear a title without setting a level', async () => {
  const user = userEvent.setup();
  vi.stubGlobal('fetch', async () =>
    Response.json({ ok: true, data: { items: [], nextCursor: null } }),
  );
  vi.mocked(assignTitle).mockResolvedValue({ ok: true, data: { saved: true } });
  show({ title, more: false, skills: [] });
  await user.click(screen.getByText('Change'));
  await user.click(screen.getByRole('combobox'));
  await user.click(await screen.findByRole('option', { name: 'None' }));
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(assignTitle).toHaveBeenCalledWith(person.id, null);
});
