import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderInTheme } from '../../../../../../test/render';
import { Catalog } from '../Catalog';
import { show } from '../../../../../../test/org-screen';
import * as actions from '../../_actions/skill';
import * as client from '../../_data/client';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
beforeEach(() => {
  vi.spyOn(actions, 'saveSkillAction');
  vi.spyOn(client, 'askData');
});

const skill = { id: crypto.randomUUID(), name: 'Writing', titleCount: 2, assessmentCount: 1 };
const page = (items: (typeof skill)[], nextCursor: string | null = null) => ({
  ok: true as const,
  data: { items, nextCursor },
});
const button = (name: string) => screen.getByRole('button', { name });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps the company list out of the team reader view', () => {
  show([], { canManage: false });
  expect(screen.queryByRole('tab', { name: 'Skills' })).toBeNull();
  expect(client.askData).not.toHaveBeenCalled();
});

it('adds a skill and lets a keyboard user correct a duplicate during rename', async () => {
  const renamed = { ...skill, name: 'Editing' };
  vi.mocked(client.askData)
    .mockResolvedValueOnce(page([]))
    .mockResolvedValueOnce(page([skill]))
    .mockResolvedValueOnce(page([renamed]));
  vi.mocked(actions.saveSkillAction)
    .mockResolvedValueOnce({ ok: true, data: skill })
    .mockResolvedValueOnce({ ok: false, kind: 'conflict' })
    .mockResolvedValueOnce({ ok: true, data: renamed });
  const user = userEvent.setup();
  expect(client.askData).not.toHaveBeenCalled();
  renderInTheme(<Catalog view="skills" />);
  await screen.findByText('No skills yet');
  screen.getByText('Add your first skill, then choose which job titles need it.');
  await user.click(button('Add skill'));
  const field = () => screen.getByRole('textbox', { name: 'Skill name' });
  await user.type(field(), ' Writing {Enter}');
  expect(actions.saveSkillAction).toHaveBeenCalledWith(null, 'Writing');
  const rename = await screen.findByRole('button', { name: 'Rename Writing' });
  expect(screen.getByText('2 job titles')).toBeTruthy();
  expect(screen.getByRole('columnheader', { name: 'Checked by' })).toBeTruthy();
  expect(screen.getByText('1 assessment')).toBeTruthy();
  rename.focus();
  await user.keyboard('{Enter}');
  expect((field() as HTMLInputElement).value).toBe('Writing');
  await user.clear(field());
  await user.type(field(), 'Reading{Enter}');
  await screen.findByText('A skill with this name already exists.');
  expect(document.activeElement).toBe(field());
  await user.clear(field());
  await user.type(field(), 'Editing{Enter}');
  await screen.findByRole('button', { name: 'Rename Editing' });
  expect(actions.saveSkillAction).toHaveBeenLastCalledWith(skill.id, 'Editing');
});

it('retries a failed page and focuses the first new skill when the last page arrives', async () => {
  vi.mocked(client.askData)
    .mockResolvedValueOnce({ ok: false, problem: 'network', requestId: null })
    .mockResolvedValueOnce(page([skill], 'next'))
    .mockResolvedValueOnce(
      page([{ id: crypto.randomUUID(), name: 'Yoga', titleCount: 0, assessmentCount: 2 }]),
    );
  const user = userEvent.setup();
  renderInTheme(<Catalog view="skills" />);
  await user.click(await screen.findByRole('button', { name: 'Try again' }));
  await user.click(await screen.findByRole('button', { name: 'Show more skills' }));
  expect(client.askData).toHaveBeenLastCalledWith(
    { view: 'skills', cursor: 'next' },
    expect.anything(),
  );
  await waitFor(() => expect(document.activeElement).toBe(button('Rename Yoga')));
  expect(screen.getByText('2 assessments')).toBeTruthy();
});
