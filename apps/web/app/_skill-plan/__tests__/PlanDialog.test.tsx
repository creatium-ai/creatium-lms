import type { SkillPlan, SkillPlanEntry } from '@open-lms/contracts';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../test/render';
import type { PlanAnswer, Side } from '../model';
import { PlanDialog } from '../PlanDialog';

const entry = (changes: Partial<SkillPlanEntry> = {}): SkillPlanEntry => ({
  number: 1,
  step: 'target',
  by: 'reviewer',
  name: 'Ana Ruiz',
  targetLevel: 4,
  level: 2,
  courses: [],
  note: null,
  at: '2026-12-08T12:00:00.000Z',
  ...changes,
});
const plan = (changes: Partial<SkillPlan> = {}): SkillPlan => ({
  skill: { id: crypto.randomUUID(), name: 'Negotiation' },
  targetLevel: 4,
  state: 'offered',
  offeredBy: 'reviewer',
  level: 2,
  revision: 1,
  entries: [entry()],
  more: false,
  ...changes,
});

afterEach(cleanup);

function open(
  initial: SkillPlan | null,
  {
    side = 'learner',
    canChange = true,
    answer = { kind: 'failed' },
  }: {
    side?: Side;
    canChange?: boolean;
    answer?: PlanAnswer;
  } = {},
) {
  const send = vi.fn(() => Promise.resolve(answer));
  const onClose = vi.fn();
  renderInTheme(
    <PlanDialog skill="Negotiation" {...{ side, initial, canChange, send, onClose }} />,
  );
  return { send, onClose, user: userEvent.setup() };
}
const button = (name: string) => screen.queryByRole('button', { name });

describe('a skill plan', () => {
  it('lets the other side agree, from the plan that is on screen', async () => {
    const agreed = plan({ state: 'agreed', revision: 2 });
    const { send, user, onClose } = open(plan(), { answer: { kind: 'saved', plan: agreed } });
    expect(screen.getByText(/Waiting for you to agree/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Agree to level 4' }));
    expect(send).toHaveBeenCalledWith({ step: 'agree', revision: 1 });
    expect(await screen.findByText('Target level 4, level 2 now • Agreed')).toBeTruthy();
    expect(button('Agree to level 4')).toBeNull();
    await user.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!);
    expect(onClose).toHaveBeenCalledWith(true);
  });

  it('offers nobody to agree with themselves, and only the reviewer to end it', () => {
    open(plan({ offeredBy: 'learner' }));
    expect(button('Agree to level 4')).toBeNull();
    expect(button('End plan')).toBeNull();
    cleanup();
    open(plan({ offeredBy: 'learner' }), { side: 'reviewer' });
    expect(button('Agree to level 4')).toBeTruthy();
    expect(button('End plan')).toBeTruthy();
  });

  it('starts with a target when there is none yet', async () => {
    const { send, user } = open(null, { answer: { kind: 'saved', plan: plan() } });
    expect(button('Save')).toHaveProperty('disabled', true);
    await user.click(screen.getByRole('combobox', { name: 'Target level' }));
    await user.click(screen.getByRole('option', { name: 'Level 4' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(send).toHaveBeenCalledWith({ step: 'target', targetLevel: 4, revision: 0 });
  });

  it('keeps a typed note when somebody else was first, and sends it from the new plan', async () => {
    const newer = plan({ state: 'agreed', revision: 5 });
    const { send, user } = open(plan(), { answer: { kind: 'changed', plan: newer } });
    await user.click(screen.getByRole('button', { name: 'Add a note' }));
    await user.type(screen.getByRole('textbox', { name: 'Note' }), 'Led a price talk');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toContain('This plan changed');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(send).toHaveBeenLastCalledWith({
        step: 'note',
        note: 'Led a price talk',
        revision: 5,
      }),
    );
  });

  it('shows what was known on the day of a note, and no buttons to who only reads', () => {
    const note = entry({ step: 'note', note: 'Good start', courses: ['Price talks'] });
    open(plan({ entries: [note], more: true }), { side: 'reviewer', canChange: false });
    const history = within(screen.getByRole('list', { name: 'History' }));
    expect(history.getByText('Ana Ruiz added a note')).toBeTruthy();
    expect(history.getByText('Level 2 then • Finished: Price talks')).toBeTruthy();
    expect(screen.getByText('Only the newest are shown.')).toBeTruthy();
    expect(screen.getByText(/Waiting for the learner to agree/)).toBeTruthy();
    expect(button('Add a note')).toBeNull();
  });
});
