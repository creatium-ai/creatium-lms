import type { Person } from '@open-lms/contracts';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { aUnit, anId } from '../../../../../test/org-units';
import { aPerson } from '../../../../../test/people';
import { renderInTheme } from '../../../../../test/render';
import { findPeopleAction } from '../../people/_pick/actions';
import { assignTitle, personJob } from '../_actions/jobs';
import { AddPerson } from '../_job/AddPerson';
import { AddMember } from '../_unit/AddMember';

vi.mock('../../people/_pick/actions', () => ({ findPeopleAction: vi.fn() }));
vi.mock('../_actions/jobs', () => ({ personJob: vi.fn(), assignTitle: vi.fn() }));

const person = aPerson({ displayName: 'Eli Park' });
const inactive = { ...person, status: 'deactivated' } as const;
const page = (...items: Person[]) => ({ kind: 'found' as const, items, next: null });
const noTitle = { ok: true as const, data: { title: null, skills: [], nextCursor: null } };
const picker = () => screen.getByRole('button', { name: /^Person/ });
const option = () => screen.findByRole('option', { name: /Eli Park/ });

async function selected(where: 'team' | 'job') {
  const user = userEvent.setup();
  const run = vi.fn().mockResolvedValue(null);
  const changes = { busy: false, answer: null, run, reload: vi.fn() };
  const job = { id: anId(), name: 'Writer', manual: true };
  vi.mocked(findPeopleAction).mockResolvedValue(page(person));
  vi.mocked(assignTitle).mockResolvedValue({ ok: true, data: { saved: true } });
  vi.mocked(personJob).mockResolvedValue(noTitle);
  renderInTheme(
    where === 'team' ? (
      <AddMember open unit={aUnit()} changes={changes} onOpen={vi.fn()} />
    ) : (
      <AddPerson job={job} close={vi.fn()} added={vi.fn()} />
    ),
  );
  await user.click(picker());
  await user.click(await option());
  const add = screen.getByRole('button', { name: where === 'team' ? 'Add to team' : 'Add' });
  return { user, add, save: where === 'team' ? run : assignTitle };
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it.each(['team', 'job'] as const)(
  'blocks a deactivated %s choice and requires a fresh pick after reactivation',
  async (where) => {
    const { user, add, save } = await selected(where);
    expect(add).toHaveProperty('disabled', false);
    vi.mocked(findPeopleAction).mockResolvedValue(page(inactive));
    await user.click(picker());
    await option();
    await user.keyboard('{Escape}');
    expect(add).toHaveProperty('disabled', true);
    expect(screen.getByRole('alert').textContent).toMatch(/deactivated/i);
    await user.click(add);
    expect(save).not.toHaveBeenCalled();

    vi.mocked(findPeopleAction).mockResolvedValue(page(person));
    await user.click(picker());
    const available = await option();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(add).toHaveProperty('disabled', true);
    await user.click(available);
    await user.click(add);
    expect(save).toHaveBeenCalledOnce();
  },
);

it('does not revive a deactivated job choice when its earlier title check finishes', async () => {
  const prior = Promise.withResolvers<typeof noTitle>();
  vi.mocked(personJob).mockReturnValueOnce(prior.promise);
  const { user, add } = await selected('job');
  vi.mocked(findPeopleAction).mockResolvedValue(page(inactive));
  await user.click(picker());
  await option();
  await user.keyboard('{Escape}');
  await act(async () => prior.resolve(noTitle));
  expect(add).toHaveProperty('disabled', true);
  expect(personJob).toHaveBeenCalledOnce();
});

it.each(['team', 'job'] as const)(
  'keeps an eligible invited %s choice without restarting its checks',
  async (where) => {
    const { user, add, save } = await selected(where);
    vi.mocked(findPeopleAction).mockResolvedValue(page({ ...person, status: 'invited' }));
    await user.click(picker());
    await option();
    await user.keyboard('{Escape}');
    await user.click(add);
    expect(save).toHaveBeenCalledOnce();
    expect(personJob).toHaveBeenCalledTimes(where === 'job' ? 1 : 0);
  },
);

it('keeps the original choice after a canceled search and a page without it', async () => {
  const { user, add, save } = await selected('team');
  const late = Promise.withResolvers<ReturnType<typeof page>>();
  vi.mocked(findPeopleAction)
    .mockReturnValueOnce(late.promise)
    .mockResolvedValue(page(aPerson({ id: anId(), displayName: 'Other' })));
  await user.click(picker());
  await waitFor(() => expect(findPeopleAction).toHaveBeenCalledTimes(2));
  await user.keyboard('{Escape}');
  await user.click(picker());
  await screen.findByRole('option', { name: /Other/ });
  await act(async () => late.resolve(page(inactive)));
  await user.keyboard('{Escape}');
  await user.click(add);
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ id: person.id }), 'add');
});
