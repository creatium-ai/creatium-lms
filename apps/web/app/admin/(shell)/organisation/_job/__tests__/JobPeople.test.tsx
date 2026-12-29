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
async function pick(title: PersonJob['title'], candidate = person) {
  const user = userEvent.setup();
  vi.mocked(findPeopleAction).mockResolvedValue({ kind: 'found', items: [candidate], next: null });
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

it('explains why a deactivated person cannot be assigned a title', async () => {
  await pick(null, { ...person, status: 'deactivated' });
  expect(dialog().getByRole('alert').textContent).toMatch(/deactivated/i);
  expect(submit().hasAttribute('disabled')).toBe(true);
  expect(personJob).not.toHaveBeenCalled();
});

const members = Array.from({ length: 16 }, (_, n) => ({
  id: crypto.randomUUID(),
  name: 'Member ' + n,
}));
function page(start: number, peopleCount: number, nextCursor: string | null) {
  const people = members.slice(start, Math.min(start + 5, peopleCount));
  return { ...job, people, peopleCount, nextCursor };
}

it('checks the count even when the first page after adding someone is the last', async () => {
  const user = await pick(null);
  vi.mocked(assignTitle).mockResolvedValue({ ok: true, data: { saved: true } });
  vi.mocked(jobPage)
    .mockResolvedValueOnce({ ok: true, data: page(1, 2, null) })
    .mockResolvedValueOnce({ ok: true, data: page(0, 2, null) });
  await user.click(submit());
  expect(jobPage).toHaveBeenCalledTimes(2);
  expect(screen.getByText('Member 0')).toBeTruthy();
});

it.each([
  ['the count drops', 12, 10],
  ['the count rises', 16, 10],
  ['a person repeats', 15, 9],
  ['the last page leaves a gap', 15, 11],
] as const)('reloads all requested pages when %s', async (_, count, start) => {
  const user = userEvent.setup();
  const next = count > 15 ? 'more' : null;
  vi.mocked(jobPage)
    .mockResolvedValueOnce({ ok: true, data: page(5, 15, 'third') })
    .mockResolvedValueOnce({ ok: true, data: page(start, count, next) })
    .mockResolvedValueOnce({ ok: true, data: page(0, count, 'fresh-second') })
    .mockResolvedValueOnce({ ok: true, data: page(5, count, 'fresh-third') })
    .mockResolvedValueOnce({ ok: true, data: page(10, count, next) });
  const initial = page(0, 15, 'second');
  initial.people[0] = { id: crypto.randomUUID(), name: 'Former member' };
  renderInTheme(<JobPeople initial={initial} />);
  const more = () => screen.getByRole('button', { name: 'Show more' });
  await user.click(more());
  await user.click(more());
  await user.click(more());
  expect(jobPage).toHaveBeenLastCalledWith(job.id, { cursor: 'fresh-third' });
  expect(screen.queryByText('Former member')).toBeNull();
  expect(screen.getByText(count + ' people')).toBeTruthy();
  const shown = members.slice(0, Math.min(count, 15));
  expect(screen.getAllByText(/^Member /)).toHaveLength(shown.length);
  for (const member of shown) {
    expect(screen.getByText(member.name)).toBeTruthy();
  }
  expect(Boolean(screen.queryByText('Show more'))).toBe(Boolean(next));
});

it('moves the focus to the first person who was not shown before', async () => {
  const user = userEvent.setup();
  renderInTheme(<JobPeople initial={{ ...page(0, 5, null) }} />);
  await user.click(screen.getByText('Show more'));
  expect(screen.queryByText('Show more')).toBeNull();
  expect(document.activeElement?.textContent).toContain('Member 4');
});

it('shows each fresh member once if the list changes again during reload', async () => {
  const user = userEvent.setup();
  vi.mocked(jobPage)
    .mockResolvedValueOnce({ ok: true, data: page(4, 10, null) })
    .mockResolvedValueOnce({ ok: true, data: page(1, 10, 'fresh') })
    .mockResolvedValueOnce({ ok: true, data: page(5, 10, null) });
  renderInTheme(<JobPeople initial={page(0, 10, 'second')} />);
  await user.click(screen.getByText('Show more'));
  await user.click(screen.getByText('Show more'));
  expect(jobPage).toHaveBeenCalledTimes(3);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByText('Member 0')).toBeNull();
  expect(screen.getByText('Member 5')).toBeTruthy();
  expect(screen.getByText('Member 9')).toBeTruthy();
  expect(screen.queryByText('Show more')).toBeNull();
});
