import type { PersonJob } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { aPerson } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { findPeopleAction } from '../../../people/_pick/actions';
import { assignTitle, jobPage, personJob } from '../../_actions/jobs';
import { JobPeople } from '../JobPeople';

vi.mock('../../../people/_pick/actions', () => ({ findPeopleAction: vi.fn() }));
vi.mock('../../_actions/jobs', () => ({
  assignTitle: vi.fn(),
  jobPage: vi.fn(),
  personJob: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const person = aPerson({ displayName: 'Person 1', email: 'person1@example.test' });
const job = {
  id: crypto.randomUUID(),
  name: 'Writer',
  manual: true,
  peopleCount: 0,
  people: [],
  targets: [],
};
const previous = { id: crypto.randomUUID(), name: 'Editor', manual: true };
const dialog = () => within(screen.getByRole('dialog'));
const submit = (name = 'Add') => dialog().getByRole('button', { name });
async function pick(title: PersonJob['title']) {
  const user = userEvent.setup();
  vi.mocked(findPeopleAction).mockResolvedValue({ kind: 'found', items: [person], next: null });
  vi.mocked(personJob).mockResolvedValue({ ok: true, data: { title, skills: [], more: false } });
  renderInTheme(<JobPeople initial={job} />);
  await user.click(screen.getByRole('button', { name: 'Add' }));
  await user.click(dialog().getByRole('button', { name: /^Person/ }));
  await user.click(await screen.findByRole('option', { name: /Person 1/ }));
  return user;
}

it('shows the current title and confirms its replacement once', async () => {
  vi.mocked(assignTitle).mockResolvedValue({
    ok: false,
    kind: 'conflict',
    paths: ['body.expectedJobRoleId'],
  });
  const user = await pick(previous);
  expect(dialog().getByText(/Editor/)).toBeTruthy();
  await user.click(submit());
  expect(dialog().getByText(/Replace Editor with Writer/)).toBeTruthy();
  expect(assignTitle).not.toHaveBeenCalled();
  await user.click(submit('Replace'));
  expect(assignTitle).toHaveBeenCalledWith(person.id, job.id, previous.id);
  expect(dialog().getByRole('alert').textContent).toContain('changed');
});

it('adds someone without a title immediately and distinguishes a sync refusal', async () => {
  vi.mocked(assignTitle).mockResolvedValue({
    ok: false,
    kind: 'conflict',
    paths: ['body.jobRoleId'],
  });
  const user = await pick(null);
  await user.click(submit());
  expect(assignTitle).toHaveBeenCalledWith(person.id, job.id, null);
  expect(dialog().getByRole('alert').textContent).toContain('A sync manages');
});

it('keeps a synced assignment read only', async () => {
  await pick({ ...previous, manual: false });
  expect(dialog().getByText(/Editor/)).toBeTruthy();
  expect(submit().hasAttribute('disabled')).toBe(true);
});

it('shows more people in pages after expanding the preview', async () => {
  const people = Array.from({ length: 25 }, (_, n) => ({
    id: crypto.randomUUID(),
    name: 'Member ' + n,
  }));
  const next = { id: person.id, name: 'Member 25' };
  vi.mocked(jobPage).mockResolvedValue({
    ok: true,
    data: { ...job, people: [next], peopleCount: 26 },
  });
  const user = userEvent.setup();
  renderInTheme(<JobPeople initial={{ ...job, people, peopleCount: 26 }} />);
  const more = () => screen.getByRole('button', { name: 'Show more' });
  await user.click(more());
  expect(screen.getByText('Member 24')).toBeTruthy();
  await user.click(more());
  expect(jobPage).toHaveBeenCalledWith(job.id, 25);
  expect(screen.getByText(next.name)).toBeTruthy();
});
