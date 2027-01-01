import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { findAudiencesAction, findCoursesAction } from '../../../courses/_actions/actions';
import { sendAction } from '../actions';
import { groupAction, peopleAction } from '../audience-actions';
import { Composer } from '../Composer';
import { choose, save } from '../copy';
import { People } from '../People';

vi.mock('../../../courses/_actions/actions', () => ({
  findAudiencesAction: vi.fn(),
  findCoursesAction: vi.fn(),
}));
vi.mock('../actions', () => ({ sendAction: vi.fn() }));
vi.mock('../audience-actions');

const name = 'Rin Vale';
const items = ['first', 'second', 'third'].map((key) => ({
  id: crypto.randomUUID(),
  name,
  email: key + '@example.test',
  team: 'West',
}));
const [first, second, third] = items;
const button = (name: string) => screen.getByRole('button', { name });
const click = (name: string) => userEvent.click(button(name));
const check = 'checkbox';
const send = 'Send';
const alertRole = 'alert';
const remove = 'Remove unavailable people';
const missing = 'not_found';
const found = 'found';
const fill = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function show() {
  vi.mocked(peopleAction).mockResolvedValue({ items, nextCursor: null });
  renderInTheme(<People initial={[]} close={vi.fn()} />);
}

it('shows and labels each namesake on the same team with their email', async () => {
  show();
  await screen.findAllByRole(check);
  for (const { email } of items) {
    const box = screen.getByRole(check, { name: new RegExp(name + '.*' + email) });
    const row = within(box.closest('label')!);
    expect(row.getByText(email).tagName).toBe('SMALL');
    expect(row.getByText('West')).toBeTruthy();
  }
});

it('picks the first match, not all teams, on Enter after a search', async () => {
  const team = { kind: 'unit', unitKind: 'team', path: '' } as const;
  const west = { ...team, name: 'West', id: crypto.randomUUID() };
  vi.mocked(findAudiencesAction).mockResolvedValue({
    kind: found,
    groups: { items: [], next: null },
    units: { items: [west], next: null },
  });
  show();
  await click('Team: Team');
  await screen.findByText('All teams');
  await userEvent.type(screen.getByLabelText('Search teams'), 'wes');
  await waitFor(() => expect(screen.queryByText('All teams')).toBeNull());
  await userEvent.keyboard('{Enter}');
  await waitFor(() =>
    expect(peopleAction).toHaveBeenLastCalledWith(expect.objectContaining({ teamId: west.id })),
  );
});

it('shows both paths for teams with the same name', async () => {
  const team = { kind: 'unit', unitKind: 'team', name: 'Sales' } as const;
  const teams = ['North', 'South'].map((path) => ({ ...team, path, id: crypto.randomUUID() }));
  const groups = { items: [], next: null };
  vi.mocked(findAudiencesAction).mockResolvedValue({
    kind: found,
    groups,
    units: { items: teams, next: null },
  });
  show();
  await click('Team: Team');
  await screen.findByText('All teams');
  expect(screen.getByText('Team in North')).toBeTruthy();
  expect(screen.getByText('Team in South')).toBeTruthy();
});

it('shows dates for matching course titles and keeps the draft label', async () => {
  const course = {
    id: crypto.randomUUID(),
    title: 'Basics',
    published: true,
    createdAt: '2026-01-10',
  };
  const other = { ...course, id: crypto.randomUUID(), createdAt: '2026-02-10' };
  const draft = { id: crypto.randomUUID(), title: 'Practice', published: false };
  const courses = [course, other, draft];
  vi.mocked(findCoursesAction).mockResolvedValue({ kind: found, items: courses, next: null });
  show();
  await click('Course: Course');
  await screen.findByText('All courses');
  expect(screen.getByText('Draft')).toBeTruthy();
  expect(screen.getByText('Basics (created Jan 10, 2026)')).toBeTruthy();
  const label = 'Basics (created Feb 10, 2026)';
  await userEvent.click(screen.getByText(label));
  expect(button('Course: ' + label)).toBeTruthy();
  expect(peopleAction).toHaveBeenLastCalledWith(expect.objectContaining({ courseId: other.id }));
});

async function selectAll() {
  for (const box of await screen.findAllByRole(check)) {
    await userEvent.click(box);
  }
}

async function confirm() {
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  await click(send);
  await userEvent.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: send }),
  );
}

const title = 'Practice';
const message = 'Meet at noon.';
async function compose() {
  vi.mocked(peopleAction).mockResolvedValue({ items, nextCursor: null });
  renderInTheme(
    <Composer backLink={{ current: null }} blocked={false} review={false} finish={vi.fn()}>
      {null}
    </Composer>,
  );
  fill(/Title/, title);
  fill(/Message/, message);
  await userEvent.click(screen.getByRole('combobox', { name: /Send to/ }));
  await userEvent.click(await screen.findByRole('option', { name: choose }));
  await selectAll();
  await click('Use 3 people');
  await confirm();
}

it('keeps everyone selected when only the linked course is missing', async () => {
  vi.mocked(sendAction).mockResolvedValue({ kind: missing, paths: ['body.courseId'] });
  await compose();
  expect((await screen.findByRole(alertRole)).textContent).toContain('Check the audience');
  expect(screen.queryByText(remove)).toBeNull();
  expect(button('3 people')).toBeTruthy();
});

it('removes only rejected people and keeps the message for review before sending again', async () => {
  vi.mocked(sendAction)
    .mockResolvedValueOnce({
      kind: missing,
      paths: ['body.audience.ids.0', 'body.audience.ids.2'],
    })
    .mockResolvedValue({ kind: 'sent' });
  await compose();
  const alert = await screen.findByRole(alertRole);
  expect(alert.textContent).toContain('These people can no longer get this notification.');
  expect(alert.textContent).toContain(first!.email);
  expect(alert.textContent).toContain(third!.email);
  expect(alert.textContent).not.toContain(second!.email);
  await click(remove);
  await waitFor(() => expect(document.activeElement).toBe(button('1 person')));
  expect(sendAction).toHaveBeenCalledOnce();
  await confirm();
  expect(sendAction).toHaveBeenLastCalledWith({
    title,
    message,
    audience: { kind: 'people', ids: [second!.id] },
  });
});

const confirmSave = 'Save';
it('lets the admin retry a group save without losing the name or active people', async () => {
  show();
  const group = 'Morning';
  vi.mocked(groupAction)
    .mockResolvedValueOnce({ ok: false, kind: missing, paths: ['body.ids.1'] })
    .mockResolvedValue({ ok: true, data: { id: crypto.randomUUID(), name: group } });
  await selectAll();
  await click(save);
  fill(/Group name/, group);
  await click(confirmSave);
  const alert = (await screen.findByRole(alertRole)).textContent;
  expect(alert).toContain('This person can no longer be in a group.');
  expect(alert).toContain(second!.email);
  await click(remove);
  await click(confirmSave);
  await screen.findByText('Saved Morning.');
  expect(groupAction).toHaveBeenLastCalledWith(
    { ids: [first!.id, third!.id], name: group },
    undefined,
  );
  expect(button('Use 2 people')).toBeTruthy();
});

it('moves the focus to the search when nobody chosen can be saved', async () => {
  show();
  vi.mocked(groupAction).mockResolvedValue({
    ok: false,
    kind: missing,
    paths: items.map((_, i) => `body.ids.${i}`),
  });
  await selectAll();
  await click(save);
  fill(/Group name/, 'Morning');
  await click(confirmSave);
  await screen.findByRole(alertRole);
  await click(remove);
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Search people')));
});
