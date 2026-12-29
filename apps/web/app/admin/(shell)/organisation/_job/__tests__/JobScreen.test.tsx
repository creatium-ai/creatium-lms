import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { saveTargets } from '../../_actions/jobs';
import { JobScreen } from '../JobScreen';

vi.mock('../../_actions/jobs', () => ({ saveTargets: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const target = { skillId: crypto.randomUUID(), targetLevel: 3 };
const people = Array.from({ length: 5 }, (_, n) => ({
  name: 'Person ' + n,
  id: crypto.randomUUID(),
}));
const job = {
  id: crypto.randomUUID(),
  name: 'Writer',
  manual: false,
  people,
  peopleCount: 5,
  targets: [{ ...target, name: 'Editing' }],
};
const button = (name: string) => screen.queryByRole('button', { name });
const save = () => button('Save changes');
it('lets a keyboard user change a synced target and undo it, with no rename or add person', async () => {
  const user = userEvent.setup();
  renderInTheme(<JobScreen initial={job} />);
  expect(button('Add')).toBeNull();
  expect(button('Rename')).toBeNull();
  expect(save()).toBeNull();
  const group = screen.getByRole('radiogroup', { name: 'Editing' });
  expect(
    group.compareDocumentPosition(screen.getByText('5 people')) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(screen.queryByText('Person 4')).toBeNull();
  await user.click(button('Show everyone')!);
  expect(screen.getByText('Person 4')).toBeTruthy();
  screen.getByRole('radio', { name: 'Editing, level 3' }).focus();
  await user.keyboard('{ArrowRight}');
  expect(screen.getByRole('radio', { checked: true }).getAttribute('value')).toBe('4');
  expect(save()).toBeTruthy();
  await user.keyboard('{ArrowLeft}');
  expect(save()).toBeNull();
  vi.mocked(saveTargets).mockResolvedValue({
    ok: false,
    kind: 'conflict',
    paths: ['body.expected'],
  });
  await user.click(button('Remove Editing')!);
  expect(screen.getByText('None yet')).toBeTruthy();
  await user.click(save()!);
  expect(saveTargets).toHaveBeenCalledWith(job.id, { expected: [target], targets: [] });
  expect((await screen.findByRole('alert')).textContent).toContain('Reload');
  expect(save()).toBeTruthy();
});
it('adds a skill, saves once and hides save', async () => {
  const user = userEvent.setup();
  const skill = { id: crypto.randomUUID(), name: 'Speaking' };
  vi.stubGlobal('fetch', async () =>
    Response.json({ ok: true, data: { items: [skill], nextCursor: null } }),
  );
  vi.mocked(saveTargets).mockResolvedValue({ ok: true, data: { saved: true } });
  renderInTheme(<JobScreen initial={{ ...job, manual: true, targets: [] }} />);
  expect(button('Add')).toBeTruthy();
  await user.click(button('Add skill')!);
  await user.click(screen.getByRole('combobox'));
  await user.click(await screen.findByRole('option', { name: 'Speaking' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add' }));
  await user.click(screen.getByRole('radio', { name: 'Speaking, level 5' }));
  await user.click(save()!);
  expect(saveTargets).toHaveBeenCalledWith(job.id, {
    expected: [],
    targets: [{ skillId: skill.id, targetLevel: 5 }],
  });
  expect(save()).toBeNull();
});
