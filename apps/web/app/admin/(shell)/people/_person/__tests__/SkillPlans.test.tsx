import type { PersonSkillPlans } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { PERSON_ID } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { callAdminApi } from '../../../../../_api/admin-call';
import { stepInPlanOf } from '../skill-plan-actions';
import { loadSkillPlans } from '../skill-plans';
import { SkillPlans } from '../SkillPlans';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../../../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));

const SKILL = '6e6e6e6e-0000-4000-8000-000000000003';
const skill = { id: SKILL, name: 'Negotiation' };
const summary: PersonSkillPlans['plans'][number] = {
  skill,
  targetLevel: 4,
  state: 'agreed',
  offeredBy: 'reviewer',
  level: 2,
  revision: 2,
};
const given = (changes: Partial<PersonSkillPlans> = {}): PersonSkillPlans => ({
  plans: [summary],
  skills: [],
  canChange: true,
  ...changes,
});
const answer = (result: object) => vi.mocked(callAdminApi).mockResolvedValue(result as never);
const load = (viewer = personWith('admin')) => loadSkillPlans(viewer, PERSON_ID);
const show = (data: PersonSkillPlans) =>
  renderInTheme(<SkillPlans personId={PERSON_ID} view={{ kind: 'plans', ...data }} />);

beforeEach(() => vi.mocked(callAdminApi).mockReset());
afterEach(cleanup);

describe('the skill plans of a person', () => {
  it('opens one with its history', async () => {
    answer({ ok: true, data: { plan: { ...summary, entries: [], more: false } } });
    show(given());
    expect(screen.getByText('Target level 4, level 2 now • Agreed')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Open the plan for Negotiation' }));
    expect(await screen.findByRole('dialog', { name: 'Negotiation' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'End plan' })).toBeTruthy();
  });

  it('says so when one cannot be opened', async () => {
    answer({ ok: false, kind: 'unavailable', reason: 'network' });
    show(given());
    await userEvent.click(screen.getByRole('button', { name: 'Open the plan for Negotiation' }));
    expect(await screen.findByText('This plan could not be opened. Try again.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers a new plan only to who may change one', () => {
    show(given({ plans: [], skills: [skill] }));
    expect(screen.getByRole('combobox', { name: 'New plan' })).toBeTruthy();
    cleanup();
    show(given({ skills: [skill], canChange: false }));
    expect(screen.queryByRole('combobox', { name: 'New plan' })).toBeNull();
  });
});

describe('reading and changing them', () => {
  it('gives nothing where there is nothing to see or to start', async () => {
    answer({ ok: true, data: given() });
    expect(await load()).toEqual({ kind: 'plans', ...given() });
    answer({ ok: true, data: given({ plans: [], skills: [skill], canChange: false }) });
    expect(await load()).toBeNull();
    answer({ ok: false, kind: 'not_found' });
    expect(await load()).toBeNull();
    answer({ ok: false, kind: 'unavailable', reason: 'network' });
    expect(await load()).toEqual({ kind: 'problem' });
  });

  it('answers a step that came too late with the plan as it is now', async () => {
    const plan = { ...summary, entries: [], more: false };
    vi.mocked(callAdminApi)
      .mockResolvedValueOnce({ ok: false, kind: 'conflict' } as never)
      .mockResolvedValueOnce({ ok: true, data: { plan } } as never);
    const step = { step: 'agree', revision: 1 };
    expect(await stepInPlanOf(PERSON_ID, SKILL, step)).toEqual({ kind: 'changed', plan });
    expect(await stepInPlanOf(PERSON_ID, SKILL, { step: 'level' })).toEqual({ kind: 'failed' });
    expect(callAdminApi).toHaveBeenCalledTimes(2);
  });
});
