import type { PersonJob } from '@open-lms/contracts';
import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { aPerson } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { assignTitle, personJob } from '../../../organisation/_actions/jobs';
import { PersonScreen } from '../PersonScreen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../organisation/_actions/jobs', () => ({
  assignTitle: vi.fn(),
  personJob: vi.fn(),
}));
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
    nextCursor: null,
    skills: [skill(4, 3), skill(2, 4), skill(null, 4), skill(1, null)],
  });
  const names = ['Courses', 'Skills', 'Job title', 'Roles'];
  expect(
    screen
      .getAllByRole('heading')
      .map((h) => h.textContent)
      .filter((name) => names.includes(name ?? '')),
  ).toEqual(names);
  for (const text of [
    'Level 4, on target',
    'Level 2, needs 4',
    'Not checked yet',
    'Level 1',
    'Synced',
  ]) {
    expect(screen.getByText(text)).toBeTruthy();
  }
  expect(screen.queryByText('Change')).toBeNull();
});
it('hides empty skills without a title and shows a failed read', () => {
  show({ title: null, skills: [], nextCursor: null });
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
  show({ title, nextCursor: null, skills: [] });
  await user.click(screen.getByText('Change'));
  await user.click(screen.getByRole('combobox'));
  await user.click(await screen.findByRole('option', { name: 'None' }));
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(assignTitle).toHaveBeenCalledWith(person.id, null, title.id);
});

it('starts on page one when a title changes between skill pages', async () => {
  const user = userEvent.setup();
  const old = skill(2, 3);
  const skipped = skill(3, 4);
  const first = skill(4, 5);
  const next = { id: crypto.randomUUID(), name: 'Reviewer', manual: true };
  vi.mocked(personJob)
    .mockResolvedValueOnce({ ok: true, data: { title: next, skills: [skipped], nextCursor: null } })
    .mockResolvedValueOnce({
      ok: true,
      data: { title: next, skills: [first], nextCursor: 'after-skill' },
    })
    .mockResolvedValueOnce({
      ok: true,
      data: { title: next, skills: [skipped], nextCursor: null },
    });
  show({ title, nextCursor: 'after-skill', skills: [old] });
  const more = () => screen.getByRole('button', { name: 'Show more skills' });
  await user.click(more());
  expect(personJob).toHaveBeenCalledWith(person.id, 'after-skill');
  expect(personJob).toHaveBeenLastCalledWith(person.id);
  expect(screen.queryByText(old.name)).toBeNull();
  expect(screen.queryByText(skipped.name)).toBeNull();
  expect(screen.getByText(next.name)).toBeTruthy();
  await user.click(more());
  expect(screen.getByText(first.name)).toBeTruthy();
  expect(screen.getByText(skipped.name)).toBeTruthy();
});

it('compares with the title seen when the window opened, and holds the choice while it saves', async () => {
  const user = userEvent.setup();
  vi.stubGlobal('fetch', async () =>
    Response.json({ ok: true, data: { items: [], nextCursor: null } }),
  );
  const next = { id: crypto.randomUUID(), name: 'Reviewer', manual: true };
  const data: PersonJob = { title: next, skills: [skill(4, 5)], nextCursor: null };
  const fresh = { ok: true as const, data };
  const late = Promise.withResolvers<typeof fresh>();
  vi.mocked(personJob).mockReset().mockReturnValueOnce(late.promise).mockResolvedValue(fresh);
  vi.mocked(assignTitle)
    .mockReset()
    .mockReturnValue(new Promise(() => {}));
  show({ title, nextCursor: 'after-skill', skills: [skill(2, 3)] });
  await user.click(screen.getByRole('button', { name: 'Show more skills' }));
  await user.click(screen.getByText('Change'));
  await user.click(screen.getByRole('combobox'));
  await user.click(await screen.findByRole('option', { name: 'None' }));
  await act(async () => late.resolve(fresh));
  expect(await screen.findByText(next.name)).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(assignTitle).toHaveBeenCalledWith(person.id, null, title.id);
  expect(screen.getByRole('combobox').hasAttribute('disabled')).toBe(true);
});

it('replays repeated skills once using fresh cursors and shows each skill once', async () => {
  const user = userEvent.setup();
  const old = skill(1, 2);
  const first = skill(2, 3);
  const last = skill(3, 4);
  const page = (skills: PersonJob['skills'], nextCursor: string | null) =>
    ({ ok: true, data: { title, skills, nextCursor } }) as const;
  vi.mocked(personJob)
    .mockClear()
    .mockResolvedValueOnce(page([old], null))
    .mockResolvedValueOnce(page([first], 'fresh'))
    .mockResolvedValueOnce(page([first, last], null));
  show({ title, nextCursor: 'next', skills: [old] });
  await user.click(screen.getByText('Show more skills'));
  expect(personJob).toHaveBeenCalledTimes(3);
  expect(personJob).toHaveBeenLastCalledWith(person.id, 'fresh');
  expect(screen.queryByText(old.name)).toBeNull();
  expect(screen.getByText(first.name)).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByText(last.name).parentElement);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('uses the action color for filled levels on the person page', () => {
  show({ title, nextCursor: null, skills: [skill(2, 3)] });
  const scale = screen.getByRole('img', { name: 'Level 2, target 3' });
  expect(getComputedStyle(scale.firstElementChild!).backgroundColor).toBe('rgb(16, 81, 90)');
});
