import type { JobDetail } from '@open-lms/contracts';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { deleteTitle, jobPage } from '../../_actions/jobs';
import { JobScreen } from '../JobScreen';

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../_actions/jobs', () => ({ deleteTitle: vi.fn(), jobPage: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const target = (name: string) => ({ skillId: crypto.randomUUID(), targetLevel: 3, name });
const job: JobDetail = {
  id: crypto.randomUUID(),
  name: 'Dock worker',
  manual: true,
  people: [],
  peopleCount: 0,
  nextCursor: null,
  nextTargetCursor: null,
  targets: [target('Safe lifting'), target('Radio talk')],
};
const lee = { id: crypto.randomUUID(), name: 'Lee' };
const held = { ...job, people: [lee], peopleCount: 1 };
const button = (name: string) => screen.queryByRole('button', { name });
const closed = () => waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
const text = () => screen.getByRole('alertdialog').textContent;

async function ask(now = job, shown = job) {
  const user = userEvent.setup();
  vi.mocked(jobPage).mockResolvedValue({ ok: true, data: now });
  renderInTheme(<JobScreen initial={shown} />);
  await user.click(button('More for Dock worker')!);
  await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
  await screen.findByRole('alertdialog');
  return user;
}

it('says what goes, deletes it and goes back to the list', async () => {
  const user = await ask();
  await screen.findByRole('button', { name: 'Delete' });
  expect(text()).toContain('Nobody has this job title. It is deleted with the 2 skill levels');
  expect(text()).toContain("This can't be undone.");
  expect(document.activeElement).toBe(button('Cancel'));
  vi.mocked(deleteTitle).mockResolvedValue({ ok: true, data: null });
  await user.click(button('Delete')!);
  expect(deleteTitle).toHaveBeenCalledWith(job.id);
  expect(router.push).toHaveBeenCalledWith('/admin/organisation/job-titles');
});

it('offers no delete while someone has it, and leads to who', async () => {
  // The page was opened before Lee was given the title.
  const user = await ask(held);
  await user.click(await screen.findByRole('button', { name: 'See the people' }));
  await closed();
  expect(document.activeElement?.textContent).toContain('Lee');
  expect(screen.getByText('1 person')).toBeTruthy();
  expect(deleteTitle).not.toHaveBeenCalled();
});

it('says how many have it when someone was given it meanwhile', async () => {
  const user = await ask();
  await screen.findByRole('button', { name: 'Delete' });
  vi.mocked(deleteTitle).mockResolvedValue({ ok: false, kind: 'conflict', paths: ['people'] });
  vi.mocked(jobPage).mockResolvedValue({ ok: true, data: held });
  await user.click(button('Delete')!);
  await screen.findByRole('button', { name: 'See the people' });
  expect(text()).toContain("Dock worker can't be deleted yet");
  expect(text()).toContain('1 person has this job title, deactivated people included.');
  expect(button('Delete')).toBeNull();
  expect(router.push).not.toHaveBeenCalled();
});

it('stays open with the reason when it could not be deleted', async () => {
  const user = await ask();
  await screen.findByRole('button', { name: 'Delete' });
  vi.mocked(deleteTitle).mockRejectedValue(new Error('offline'));
  await user.click(button('Delete')!);
  expect((await screen.findByRole('alert')).textContent).toContain('Could not finish. Try again.');
  await user.click(button('Cancel')!);
  await closed();
  expect(document.activeElement).toBe(button('More for Dock worker'));
});

it('is not there for a synced title', () => {
  renderInTheme(<JobScreen initial={{ ...job, manual: false }} />);
  expect(button('More for Dock worker')).toBeNull();
});
