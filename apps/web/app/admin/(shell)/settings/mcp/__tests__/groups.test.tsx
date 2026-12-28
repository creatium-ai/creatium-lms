import type { McpSettings } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { saveMcp } from '../actions';
import { Controls } from '../Controls';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../actions', () => ({ saveMcp: vi.fn() }));

const LIST = { name: 'list_courses', label: 'List courses', does: 'reads' } as const;
const ADD = {
  name: 'create_draft_course',
  label: 'Create a draft course',
  does: 'changes',
} as const;
const settings: McpSettings = {
  enabled: true,
  chatgpt: true,
  claude: false,
  version: 4,
  serverEnabled: true,
  url: 'https://example.org/mcp',
  groups: [
    { id: 'learning', on: true, tools: [LIST] },
    { id: 'courses', on: true, tools: [LIST, ADD] },
    { id: 'people', on: false, tools: [LIST] },
  ],
};
const show = (changes: Partial<McpSettings> = {}) =>
  renderInTheme(<Controls settings={{ ...settings, ...changes }} />);
const toggle = (name: string) => screen.getByRole('switch', { name });
const isOn = (name: string) => toggle(name).getAttribute('aria-checked') === 'true';
const ask = (name: string) => {
  fireEvent.click(toggle(name));
  return within(screen.getByRole('alertdialog'));
};
const yes = (dialog: ReturnType<typeof ask>, name: string) =>
  fireEvent.click(dialog.getByRole('button', { name }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('the switch of each group of tools', () => {
  it('shows which are on, in the order of the API', () => {
    show();
    expect(screen.getByRole('heading', { name: 'What Claude and ChatGPT can do' })).toBeTruthy();
    const names = screen.getAllByRole('switch').map((one) => one.getAttribute('aria-label'));
    expect(names).toEqual([
      'Assistants',
      'ChatGPT',
      'Claude',
      'Own learning',
      'Courses',
      'People and teams',
    ]);
    expect([isOn('Courses'), isOn('People and teams')]).toEqual([true, false]);
  });

  it('asks first, then sends this group and no other', async () => {
    const off = settings.groups?.map((one) => ({ ...one, on: one.id === 'learning' }));
    const saved = { ...settings, version: 5, groups: off };
    vi.mocked(saveMcp).mockResolvedValue({ kind: 'saved', settings: saved });
    show();
    const dialog = ask('Courses');
    expect(dialog.getByText('Turn off Courses?')).toBeTruthy();
    expect(dialog.getByText('Nobody can use these tools through an assistant.')).toBeTruthy();
    expect(saveMcp).not.toHaveBeenCalled();
    yes(dialog, 'Turn off');
    await waitFor(() => expect(isOn('Courses')).toBe(false));
    expect(saveMcp).toHaveBeenCalledWith({
      enabled: true,
      chatgpt: true,
      claude: false,
      version: 4,
      groups: [{ id: 'courses', on: false }],
    });
  });

  it('turns one on again, and says that a role still decides', () => {
    vi.mocked(saveMcp).mockReturnValue(new Promise(() => undefined));
    show();
    const dialog = ask('People and teams');
    expect(dialog.getByText('Each person gets only what their role allows.')).toBeTruthy();
    yes(dialog, 'Turn on');
    const groups = [{ id: 'people', on: true }];
    expect(saveMcp).toHaveBeenCalledWith(expect.objectContaining({ groups }));
  });

  it('leaves the groups out of a change to an assistant', () => {
    vi.mocked(saveMcp).mockReturnValue(new Promise(() => undefined));
    show();
    yes(ask('Claude'), 'Turn on');
    expect(vi.mocked(saveMcp).mock.calls[0]?.[0]).not.toHaveProperty('groups');
  });

  it('is blocked while all assistants are off, and says why', () => {
    show({ enabled: false });
    const courses = toggle('Courses');
    expect(courses.hasAttribute('disabled')).toBe(true);
    expect(isOn('Courses')).toBe(false);
    const reason = document.getElementById(courses.getAttribute('aria-describedby') ?? '');
    expect(reason?.textContent).toBe('Turn this on to use ChatGPT or Claude.');
  });

  it.each(['refused', 'conflict', 'failed'] as const)(
    'keeps what was saved after %s',
    async (kind) => {
      vi.mocked(saveMcp).mockResolvedValue({ kind });
      show();
      yes(ask('Courses'), 'Turn off');
      await screen.findByText('Reload');
      expect(isOn('Courses')).toBe(true);
      expect(toggle('Courses').hasAttribute('disabled')).toBe(true);
    },
  );
});

it('lets an admin read the tools of a group that is off before turning it on', () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: '1 tool People and teams' }));
  const tools = within(screen.getByRole('list', { name: 'People and teams' }));
  expect(tools.getAllByRole('listitem')).toHaveLength(1);
  expect(isOn('People and teams')).toBe(false);
});

const SEEN = 'Team managers see their teams, company-wide managers and auditors see everyone.';

// Progress names people while the group of people is off, so its own line has to say so.
it.each([
  ['People and teams', SEEN],
  ['Progress and reports', `Shows each person's name or email. ${SEEN}`],
])('says of %s whose data each role sees', (name, line) => {
  show({
    groups: [
      { id: 'people', on: false, tools: [LIST] },
      { id: 'progress', on: true, tools: [LIST] },
    ],
  });
  const row = screen.getByText(name).closest('li');
  expect(row?.textContent).toContain(`${name}Managers and admins${line}1 tool`);
});

describe('without groups to show', () => {
  it('an older API leaves the rest of the page as it was', () => {
    show({ groups: undefined });
    expect(screen.queryByText('What Claude and ChatGPT can do')).toBeNull();
    expect(screen.getAllByRole('switch')).toHaveLength(3);
  });

  it('a server with assistants off shows no card', () => {
    show({ serverEnabled: false, url: null });
    expect(screen.queryByText('What Claude and ChatGPT can do')).toBeNull();
  });
});
