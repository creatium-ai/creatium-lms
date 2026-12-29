import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { show } from '../../../../../../test/org-screen';
import { renderInTheme } from '../../../../../../test/render';
import { saveJobRoleAction } from '../../_actions/actions';
import { JobScreen } from '../../_job/JobScreen';
import { Catalog } from '../Catalog';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({ saveJobRoleAction: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const button = (name: string) => screen.getByRole('button', { name });
const job = { id: crypto.randomUUID(), name: 'Writer', manual: true };
const page = (items: unknown[], nextCursor: string | null = null) =>
  Response.json({ ok: true, data: { items, nextCursor } });
function list(read: ReturnType<typeof vi.fn>) {
  vi.stubGlobal('fetch', read);
  renderInTheme(<Catalog view="jobs" />);
  return userEvent.setup();
}
it('shows tabs with separate addresses only to managers of the organization', () => {
  show([], { canManage: false });
  expect(screen.queryByText('Job titles')).toBeNull();
  cleanup();
  show([]);
  expect(screen.getAllByRole('tab').map((tab) => tab.getAttribute('href'))).toEqual([
    '/admin/organisation',
    '/admin/organisation/job-titles',
    '/admin/organisation/skills',
  ]);
});
it('opens a title from its row, shows counts and keeps additions while paging', async () => {
  const first = { ...job, id: crypto.randomUUID(), name: 'Editor', peopleCount: 1, skillCount: 4 };
  const read = vi
    .fn()
    .mockResolvedValueOnce(page([first], 'more'))
    .mockResolvedValueOnce(page([job, { ...first, id: '2', name: 'Artist' }]));
  const user = list(read);
  expect((await screen.findByRole('link', { name: 'Editor' })).getAttribute('href')).toBe(
    '/admin/organisation/job-titles/' + first.id,
  );
  expect(screen.getByText('4 skills')).toBeTruthy();
  expect(screen.getByText('1 person')).toBeTruthy();
  vi.mocked(saveJobRoleAction).mockResolvedValue({ ok: true, data: job });
  await user.click(button('Add job title'));
  await user.keyboard('Writer{Enter}');
  await screen.findByText('None yet');
  await user.click(button('Show more job titles'));
  await screen.findByText('Artist');
  expect(screen.getAllByText('Writer')).toHaveLength(1);
});
it('retries a failed read and keeps a rejected name', async () => {
  const user = list(vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(page([])));
  await user.click(await screen.findByRole('button', { name: 'Try again' }));
  await screen.findByText('No job titles yet');
  screen.getByText('Add your first job title, then choose the skills it needs.');
  vi.mocked(saveJobRoleAction).mockResolvedValue({
    ok: false,
    kind: 'conflict',
    paths: ['body.name'],
  });
  await user.click(button('Add job title'));
  await user.keyboard('Writer{Enter}');
  await screen.findByText('That job title already exists.');
  expect(screen.getByDisplayValue('Writer')).toBeTruthy();
});
it('renames from the title page by keyboard and retains a stale edit', async () => {
  const user = userEvent.setup();
  renderInTheme(
    <JobScreen
      initial={{
        ...job,
        peopleCount: 0,
        people: [],
        targets: [],
        nextCursor: null,
        nextTargetCursor: null,
      }}
    />,
  );
  vi.mocked(saveJobRoleAction)
    .mockResolvedValueOnce({ ok: false, kind: 'conflict', paths: ['body.expectedName'] })
    .mockResolvedValueOnce({ ok: true, data: { ...job, name: 'Author' } });
  button('Rename').focus();
  await user.keyboard('{Enter}');
  await user.clear(screen.getByLabelText('Job title'));
  await user.keyboard('Author{Enter}');
  await screen.findByText(/Someone renamed/);
  expect(screen.getByDisplayValue('Author')).toBeTruthy();
  expect(saveJobRoleAction).toHaveBeenCalledWith({
    id: job.id,
    name: 'Author',
    expectedName: 'Writer',
  });
  await user.click(button('Save name'));
  await screen.findByRole('heading', { name: 'Author' });
});

function phoneStyles(element: Element) {
  const sheets = Array.from(document.styleSheets);
  const media = sheets
    .flatMap((sheet) => Array.from(sheet.cssRules))
    .filter(
      (rule): rule is CSSMediaRule =>
        rule instanceof CSSMediaRule && rule.conditionText.includes('max-width'),
    );
  const rules = media.flatMap((rule) => Array.from(rule.cssRules));
  return rules
    .filter(
      (rule): rule is CSSStyleRule =>
        rule instanceof CSSStyleRule &&
        rule.selectorText.includes('button') &&
        element.matches(rule.selectorText),
    )
    .map((rule) => rule.style);
}

it('keeps all three tab bars inside the same header with 24px below', async () => {
  show([]);
  const header = () =>
    screen.getByRole('heading', { level: 1 }).parentElement!.parentElement!.parentElement!;
  const shared = header().className;
  expect(header().contains(screen.getByRole('tablist'))).toBe(true);
  expect(getComputedStyle(header().parentElement!).gap).toBe('24px');
  const add = button('Add team');
  expect(phoneStyles(add).some((style) => style.height === '44px')).toBe(true);
  expect(phoneStyles(add.querySelector('svg')!).some((style) => style.display === 'block')).toBe(
    true,
  );
  for (const view of ['jobs', 'skills'] as const) {
    cleanup();
    vi.stubGlobal('fetch', async () => page([]));
    renderInTheme(<Catalog view={view} />);
    await screen.findByText(/No .* yet/);
    expect(header().className).toBe(shared);
    expect(header().contains(screen.getByRole('tablist'))).toBe(true);
    expect(getComputedStyle(header().parentElement!).gap).toBe('24px');
  }
});
