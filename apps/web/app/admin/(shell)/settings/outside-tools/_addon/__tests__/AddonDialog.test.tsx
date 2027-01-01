import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AddonRead, AddonUpdate } from '@open-lms/contracts';
import { aTool } from '../../../../../../../test/outside-tools';
import { renderInTheme } from '../../../../../../../test/render';
import type { ShellEntry } from '../../../../../_ui/shell-model';
import { ToolsScreen } from '../../_screen/ToolsScreen';
import { installAddonAction, readAddonAction, updateAddonAction } from '../actions';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({}));
vi.mock('../actions', () => ({
  readAddonAction: vi.fn(),
  installAddonAction: vi.fn(),
  updateAddonAction: vi.fn(),
}));

const ENTRY: ShellEntry = {
  key: 'outside-tools',
  label: 'Outside tools',
  path: '/admin/settings/outside-tools',
  icon: 'gear',
  summary: 'What a course can open',
};
const ADDON: AddonRead = {
  kind: 'addon',
  name: 'Quiz',
  domain: 'quiz.example.test',
  runsAt: ['quiz.example.test', 'eu.quiz.example.test'],
  toldAt: 'hooks.example.test',
  maker: 'Example Learning',
  asks: { fields: ['name'], roster: 'emails', events: ['course.completed'] },
};
const actor = userEvent.setup();
const show = (takesAddons?: true) =>
  renderInTheme(
    <ToolsScreen
      entry={ENTRY}
      view={{ kind: 'list', tools: [aTool()], sharesPersonData: true, takesAddons }}
      canMakeCourse={false}
    />,
  );
const box = (name: RegExp) => screen.queryByRole('checkbox', { name });
// The page behind it has an "Add tool" of its own, which nobody can reach while this is open.
const dialog = () => within(screen.getByRole('dialog'));
const press = (name: string) => actor.click(dialog().getByRole('button', { name }));

/** Chooses a file the API says this of. */
async function choose(read: AddonRead): Promise<void> {
  vi.mocked(readAddonAction).mockResolvedValue(read);
  show(true);
  await actor.click(screen.getByRole('button', { name: 'Add from a file' }));
  const file = new File(['{}'], 'quiz.json', { type: 'application/json' });
  file.text = () => Promise.resolve('{}');
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
  await waitFor(() => expect(readAddonAction).toHaveBeenCalledWith({ file: '{}' }));
}

beforeEach(() => {
  // jsdom has no layout, so nothing to scroll.
  Element.prototype.scrollIntoView = vi.fn();
  vi.mocked(readAddonAction).mockReset();
  vi.mocked(installAddonAction).mockReset();
  vi.mocked(updateAddonAction).mockReset();
});
afterEach(cleanup);

it('is offered only where the server takes add-ons', () => {
  show();
  expect(screen.queryByRole('button', { name: 'Add from a file' })).toBeNull();
});

it('has no tick set, and sends only what is ticked', async () => {
  await choose(ADDON);
  expect(await screen.findByText(/Made by Example Learning/)).toBeTruthy();
  const boxes = screen.getAllByRole<HTMLInputElement>('checkbox');
  expect(boxes.map(({ checked }) => checked)).toEqual([false, false, false]);
  await actor.click(box(/^Read who is in a course|in a course/)!);
  await actor.click(box(/Course completed/)!);
  const tool = aTool({ name: 'Quiz' });
  const secret = 'whsec_made-up';
  vi.mocked(installAddonAction).mockResolvedValue({ kind: 'installed', tool, secret });
  await press('Add tool');
  expect(installAddonAction).toHaveBeenCalledWith({
    file: '{}',
    allow: { fields: [], roster: 'names', events: ['course.completed'] },
  });
  expect(await screen.findByText(secret)).toBeTruthy();
  expect(screen.getByText(tool.platform.clientId)).toBeTruthy();
  await press('Done');
  await waitFor(() => expect(screen.queryByText(secret)).toBeNull());
});

it('has the values of its maker in one line that is closed', async () => {
  await choose({ ...ADDON, custom: { level: 'two' } });
  const extras = (await screen.findByText('Extra values it asks for')).closest('details');
  expect(extras?.open).toBe(false);
  expect(extras?.textContent).toContain('leveltwo');
});

it('has no such line without them', async () => {
  await choose(ADDON);
  await screen.findByText(/Made by Example Learning/);
  expect(screen.queryByText('Extra values it asks for')).toBeNull();
});

it('offers no tick on a server that shares nothing about people', async () => {
  await choose({ ...ADDON, nothingShared: true });
  expect(await screen.findByText(/tells add-ons nothing about people/)).toBeTruthy();
  expect(screen.queryAllByRole('checkbox')).toEqual([]);
});

it.each<[AddonRead, RegExp]>([
  [{ kind: 'wrong', parts: ['jwks_uri'] }, /look at: jwks_uri/],
  [{ kind: 'not_https', parts: ['jwks_uri'] }, /start with https:\/\/\. .* to change: jwks_uri/],
  [{ kind: 'not_listed', hosts: ['quiz.example.test'] }, /to allow quiz\.example\.test/],
  [
    { kind: 'there', name: 'Our quiz' },
    /called Our quiz\. If you never got the secret .* choose New secret/,
  ],
])('says why the file cannot be used: $kind', async (read, words) => {
  await choose(read);
  expect(await screen.findByText(words)).toBeTruthy();
  expect(dialog().queryByRole('button', { name: 'Add tool' })).toBeNull();
});

it('stays on the question when it was not added, and says why', async () => {
  await choose(ADDON);
  const message = 'You have this add-on already.';
  vi.mocked(installAddonAction).mockResolvedValue({ kind: 'not_added', message });
  await screen.findByText(/Made by/);
  await press('Add tool');
  expect((await screen.findByRole('alert')).textContent).toContain(message);
});

const CHANGES: AddonUpdate = {
  name: 'Our quiz',
  has: { fields: ['name', 'email'], roster: 'names', events: [] },
  wants: { fields: [], roster: 'emails', events: ['course.completed'] },
  changes: ['addresses'],
  seen: 'as it was',
};
const UPDATE: AddonRead = { ...ADDON, name: 'A new name', update: CHANGES };

it('says what a new file changes, and ticks only what was allowed before', async () => {
  await choose(UPDATE);
  expect(await screen.findByText('Update Our quiz?')).toBeTruthy();
  expect(
    screen.getByText(/more: Who is in a course, with their email addresses, Course completed\./),
  ).toBeTruthy();
  const lines = screen.getAllByRole('listitem').map(({ textContent }) => textContent);
  expect(lines).toContain('It opens at other addresses.');
  expect(lines).toContain('It no longer asks for this, and loses it: Email address.');
  const ticked = screen.getAllByRole<HTMLInputElement>('checkbox').map(({ checked }) => checked);
  expect(ticked).toEqual([true, true, false, false]);
  const tool = aTool({ name: 'Our quiz' });
  vi.mocked(updateAddonAction).mockResolvedValue({ kind: 'installed', tool, secret: null });
  await press('Update tool');
  expect(updateAddonAction).toHaveBeenCalledWith({
    file: '{}',
    allow: { fields: ['name'], roster: 'names', events: [] },
    seen: 'as it was',
  });
  // Once to be read out, and once to be seen.
  expect((await screen.findAllByText('The tool was updated.')).length).toBeGreaterThan(0);
  expect(installAddonAction).not.toHaveBeenCalled();
});

it.each<[string, AddonRead]>([
  ['a new one', ADDON],
  ['another file of one', UPDATE],
])('names every host that gets something: %s', async (_, read) => {
  await choose(read);
  const line = 'Made by Example Learning. It runs at quiz.example.test, eu.quiz.example.test.';
  expect(await screen.findByText(line)).toBeTruthy();
  expect(screen.getByText('It is sent to hooks.example.test.')).toBeTruthy();
});

it('says so when none of them is at the domain of the file', async () => {
  await choose({ ...ADDON, runsAt: ['lab.example.test', 'notquiz.example.test'] });
  const words =
    /runs at lab\.example\.test, .* calls it quiz\.example\.test, but it has no address/;
  expect(await screen.findByText(words)).toBeTruthy();
});

it('says where it opens', async () => {
  const opensAt = ['next.example.test', 'login.example.test'];
  await choose({ ...ADDON, update: { ...CHANGES, opensAt } });
  const line = 'It opens at other addresses: next.example.test, login.example.test.';
  expect(await screen.findByText(line)).toBeTruthy();
});

it.each([
  [1, '1 lesson or library item stays at the address it was chosen with.'],
  [3, '3 lessons or library items stay at the address they were chosen with.'],
])('says how many do not move with it: %s', async (staying, line) => {
  await choose({ ...ADDON, update: { ...CHANGES, staying } });
  expect(await screen.findByText(line)).toBeTruthy();
});

it('names the new host of the key and of the webhook', async () => {
  const changes: AddonUpdate['changes'] = ['key', 'webhook_address'];
  const now = { keyAt: 'keys.example.test', toldAt: 'hooks.example.test:8443' };
  await choose({ ...ADDON, update: { ...CHANGES, changes, ...now } });
  const key = 'It proves who it is with another key, at keys.example.test.';
  expect(await screen.findByText(key)).toBeTruthy();
  expect(screen.getByText(/another address, at hooks\.example\.test:8443\. The old/)).toBeTruthy();
});

it('shows a port, and still sees that the host is the one of its file', async () => {
  await choose({ ...ADDON, runsAt: ['quiz.example.test:8443'] });
  const line = 'Made by Example Learning. It runs at quiz.example.test:8443.';
  expect(await screen.findByText(line)).toBeTruthy();
});

it('shows the new secret of an update once, and does not lose it to a press beside it', async () => {
  await choose(UPDATE);
  await screen.findByText('Update Our quiz?');
  const tool = aTool({ name: 'Our quiz' });
  const secret = 'whsec_made-up';
  vi.mocked(updateAddonAction).mockResolvedValue({ kind: 'installed', tool, secret });
  await press('Update tool');
  expect(await screen.findByText('Our quiz is updated')).toBeTruthy();
  await actor.keyboard('{Escape}');
  expect(screen.getByText(secret)).toBeTruthy();
});
