import type { JobRole } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { show } from '../../../../../../test/org-screen';
import { saveJobRoleAction } from '../../_actions/actions';

// Other Teams tests replace the same server actions with just the ones they exercise.
vi.hoisted(() => vi.resetModules());
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({ saveJobRoleAction: vi.fn() }));

beforeEach(() => resetNavigation('/admin/organisation'));
afterEach(() => {
  cleanup();
  vi.mocked(saveJobRoleAction).mockReset();
  vi.unstubAllGlobals();
});

const button = (name: string) => screen.getByRole('button', { name });
const page = (items: JobRole[], nextCursor: string | null = null) =>
  Response.json({ ok: true, data: { items, nextCursor } });

it('keeps the job title controls off the page for a team manager', () => {
  const { api } = show([], { canManage: false });
  expect(screen.queryByText('Job titles')).toBeNull();
  expect(api.asked).toEqual([]);
});

it('adds two job titles and renames one by keyboard', async () => {
  const { user } = show([]);
  const jobs: JobRole[] = [];
  const read = vi.fn(async () => page(jobs));
  vi.stubGlobal('fetch', read);
  vi.mocked(saveJobRoleAction).mockImplementation(async (input) => {
    const { id, name } = input as JobRole;
    const job = { id: id ?? crypto.randomUUID(), name, manual: true };
    if (id) {
      jobs.splice(
        jobs.findIndex((item) => item.id === id),
        1,
        job,
      );
    } else {
      jobs.push(job);
    }
    return { ok: true, data: job };
  });
  expect(read).not.toHaveBeenCalled();
  button('Job titles').focus();
  await user.keyboard('{Enter}');
  await screen.findByText('No job titles yet');
  for (const name of ['Designer', 'Editor']) {
    await user.click(button('Add job title'));
    await user.keyboard(name + '{Enter}');
    expect(saveJobRoleAction).toHaveBeenCalled();
    await screen.findByText(name);
  }
  const first = jobs[0]?.id;
  expect(first).toBeTruthy();
  button('Designer Rename').focus();
  await user.keyboard('{Enter}');
  const input = within(screen.getByRole('dialog')).getByLabelText('Job title');
  await user.clear(input);
  await user.keyboard('Artist{Enter}');
  await screen.findByText('Artist');
  expect(screen.getByText('Editor')).toBeTruthy();
  expect(screen.queryByText('Designer')).toBeNull();
  expect(saveJobRoleAction).toHaveBeenLastCalledWith({
    id: first,
    name: 'Artist',
    expectedName: 'Designer',
  });
});

it('keeps a new title visible past 25 rows and never duplicates it when loading more', async () => {
  const { user } = show([]);
  const job = (name: string) => ({ id: crypto.randomUUID(), name, manual: true });
  const titles = Array.from({ length: 25 }, (_, index) => job(`Analyst ${index}`));
  const saved = job('Writer');
  const read = vi
    .fn()
    .mockResolvedValueOnce(page(titles, 'more'))
    .mockResolvedValueOnce(page([job('Editor'), saved]));
  vi.stubGlobal('fetch', read);
  vi.mocked(saveJobRoleAction).mockResolvedValue({ ok: true, data: saved });
  await user.click(button('Job titles'));
  await screen.findByText('Analyst 24');
  await user.click(button('Add job title'));
  await user.keyboard('Writer{Enter}');
  await screen.findByRole('button', { name: 'Writer Rename' });
  expect(read).toHaveBeenCalledTimes(1);
  await user.click(button('Show more job titles'));
  await screen.findByText('Editor');
  expect(screen.getAllByText('Writer')).toHaveLength(1);
  expect(screen.getByText('Analyst 24')).toBeTruthy();
});

it('warns when another admin has renamed the title and keeps the unsaved name', async () => {
  const { user } = show([]);
  const title = { id: crypto.randomUUID(), name: 'Writer', manual: true };
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(page([title]))
      .mockResolvedValueOnce(page([{ ...title, name: 'Editor' }])),
  );
  vi.mocked(saveJobRoleAction).mockResolvedValue({
    ok: false,
    kind: 'conflict',
    paths: ['body.expectedName'],
  });
  await user.click(button('Job titles'));
  await user.click(await screen.findByRole('button', { name: 'Writer Rename' }));
  await user.clear(screen.getByLabelText('Job title'));
  await user.keyboard('Author{Enter}');
  await screen.findByText(/Someone renamed this job title/);
  expect(screen.getByDisplayValue('Author')).toBeTruthy();
  await user.click(button('Cancel'));
  await user.click(button('Job titles'));
  await user.click(button('Job titles'));
  await screen.findByText('Editor');
});

it('retries a failed read and keeps a rejected name in the editor', async () => {
  const { user } = show([]);
  vi.stubGlobal(
    'fetch',
    vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(page([])),
  );
  await user.click(button('Job titles'));
  await user.click(await screen.findByRole('button', { name: 'Try again' }));
  await screen.findByText('No job titles yet');
  vi.mocked(saveJobRoleAction).mockResolvedValue({
    ok: false,
    kind: 'conflict',
    paths: ['body.name'],
  });
  await user.click(button('Add job title'));
  await user.keyboard('Analyst{Enter}');
  expect(saveJobRoleAction).toHaveBeenCalled();
  await screen.findByText('That job title already exists.');
  expect(screen.getByDisplayValue('Analyst')).toBeTruthy();
});
