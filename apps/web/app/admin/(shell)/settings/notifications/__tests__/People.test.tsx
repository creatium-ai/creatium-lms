import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { findAudiencesAction, findCoursesAction } from '../../../courses/_actions/actions';
import { sendAction } from '../actions';
import { groupAction, groupsAction, peopleAction } from '../audience-actions';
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

it('shows both paths for teams with the same name', async () => {
  const teams = ['North', 'South'].map(
    (path) =>
      ({
        kind: 'unit',
        unitKind: 'team',
        name: 'Sales',
        path,
        id: crypto.randomUUID(),
      }) as const,
  );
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

it('keeps the draft label in the course filter', async () => {
  const course = { id: crypto.randomUUID(), title: 'Basics', published: false };
  vi.mocked(findCoursesAction).mockResolvedValue({ kind: found, items: [course], next: null });
  show();
  await click('Course: Course');
  await screen.findByText('All courses');
  expect(screen.getByText('Draft')).toBeTruthy();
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
function writeDraft() {
  vi.mocked(peopleAction).mockResolvedValue({ items, nextCursor: null });
  renderInTheme(
    <Composer backLink={{ current: null }} blocked={false} review={false} finish={vi.fn()}>
      {null}
    </Composer>,
  );
  fill(/Title/, title);
  fill(/Message/, message);
}
async function selectOption(label: RegExp, option: string) {
  await userEvent.click(screen.getByRole('combobox', { name: label }));
  await userEvent.click(await screen.findByRole('option', { name: option }));
}

it('confirms the current group name after reopening the picker', async () => {
  const id = crypto.randomUUID();
  const saved = 'A saved group';
  const target = /Send to/;
  vi.mocked(groupsAction)
    .mockResolvedValueOnce([{ id, name: 'Early shift' }])
    .mockResolvedValue([{ id, name: 'Day shift' }]);
  writeDraft();
  await selectOption(target, saved);
  await selectOption(/Group/, 'Early shift');
  await selectOption(target, 'Everyone');
  await selectOption(target, saved);
  await screen.findByText('Day shift');
  await click(send);
  expect(screen.getByText('Send to Day shift?')).toBeTruthy();
});

async function compose() {
  writeDraft();
  await selectOption(/Send to/, choose);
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
  expect(alert.textContent).toContain(first!.email);
  expect(alert.textContent).toContain(third!.email);
  expect(alert.textContent).not.toContain(second!.email);
  await click(remove);
  expect(button('1 person')).toBeTruthy();
  expect(sendAction).toHaveBeenCalledOnce();
  await confirm();
  expect(sendAction).toHaveBeenLastCalledWith({
    title,
    message,
    audience: { kind: 'people', ids: [second!.id] },
  });
});

it('lets the admin retry a group save without losing the name or active people', async () => {
  show();
  const group = 'Morning';
  vi.mocked(groupAction)
    .mockResolvedValueOnce({ ok: false, kind: missing, paths: ['body.ids.1'] })
    .mockResolvedValue({ ok: true, data: { id: crypto.randomUUID(), name: group } });
  await selectAll();
  await click(save);
  fill(/Group name/, group);
  await click('Save');
  expect((await screen.findByRole(alertRole)).textContent).toContain(second!.email);
  await click(remove);
  await click('Save');
  await screen.findByText('Saved Morning.');
  expect(groupAction).toHaveBeenLastCalledWith(
    { ids: [first!.id, third!.id], name: group },
    undefined,
  );
  expect(button('Use 2 people')).toBeTruthy();
});
