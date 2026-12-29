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
  nextCursor: null,
  nextTargetCursor: null,
  people: [],
  targets: [],
};
const previous = { id: crypto.randomUUID(), name: 'Editor', manual: true };
const dialog = () => within(screen.getByRole('dialog'));
const submit = (name = 'Add') => dialog().getByRole('button', { name });
async function pick(title: PersonJob['title']) {
  const user = userEvent.setup();
  vi.mocked(findPeopleAction).mockResolvedValue({ kind: 'found', items: [person], next: null });
  vi.mocked(personJob).mockResolvedValue({
    ok: true,
    data: { title, skills: [], nextCursor: null },
  });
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
  expect(dialog().getByRole('status', { name: 'Job title now' }).textContent).toContain(
    'Job title now',
  );
  expect(dialog().getByRole('status').textContent).toContain('Editor');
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

it('keeps paging after a member leaves and the count drops to the number shown', async () => {
  const people = Array.from({ length: 25 }, (_, n) => ({
    id: crypto.randomUUID(),
    name: 'Member ' + n,
  }));
  const next = { id: person.id, name: 'Member 25' };
  vi.mocked(jobPage).mockResolvedValue({
    ok: true,
    data: { ...job, people: [next], peopleCount: 26, nextCursor: 'last-page' },
  });
  const user = userEvent.setup();
  renderInTheme(
    <JobPeople initial={{ ...job, people, peopleCount: 27, nextCursor: 'after-members' }} />,
  );
  const more = () => screen.getByRole('button', { name: 'Show more' });
  await user.click(more());
  expect(screen.getByText('Member 24')).toBeTruthy();
  await user.click(more());
  expect(jobPage).toHaveBeenCalledWith(job.id, { cursor: 'after-members' });
  expect(screen.getByText(next.name)).toBeTruthy();
  vi.mocked(jobPage).mockResolvedValue({
    ok: true,
    data: { ...job, people: [{ id: crypto.randomUUID(), name: 'Last member' }], peopleCount: 26 },
  });
  await user.click(more());
  expect(jobPage).toHaveBeenLastCalledWith(job.id, { cursor: 'last-page' });
  expect(screen.getByText('Last member')).toBeTruthy();
  expect(screen.queryByText('Show more')).toBeNull();
});
