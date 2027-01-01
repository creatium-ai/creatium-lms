import { cleanup, fireEvent, screen } from '@testing-library/react';
import { revalidatePath } from 'next/cache';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { callAdminApi } from '../../../../../_api/admin-call';
import { loadSkillsCard } from '../load';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));

const NEGOTIATION = { id: '6e6e6e6e-0000-4000-8000-000000000003', name: 'Negotiation' };
const FORECASTING = { id: '6e6e6e6e-0000-4000-8000-000000000002', name: 'Forecasting' };
const path = `/courses/${COURSE_ID}/skills`;
const api = vi.mocked(callAdminApi);

async function show(skills: object[] = [FORECASTING, NEGOTIATION], skillIds: string[] = []) {
  api.mockImplementation((call) =>
    Promise.resolve({
      ok: true,
      data: call.path === path ? { skillIds } : { items: skills, nextCursor: null },
    } as never),
  );
  renderInTheme(<>{await loadSkillsCard(COURSE_ID)}</>);
}
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
async function add(name: string) {
  fireEvent.click(screen.getByRole('button', { name: /^Skills it supports/ }));
  fireEvent.click(await screen.findByRole('option', { name }));
}

beforeEach(() => {
  api.mockReset();
  vi.mocked(revalidatePath).mockClear();
});
afterEach(cleanup);

it('saves the skills an author adds, with what was there before', async () => {
  await show([FORECASTING, NEGOTIATION], [FORECASTING.id]);
  expect(screen.getByText(/It doesn’t change their level/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  await add('Negotiation');
  const skillIds = [FORECASTING.id, NEGOTIATION.id];
  api.mockResolvedValueOnce({ ok: true, data: { skillIds } });
  save();
  expect((await screen.findByRole('status')).textContent).toBe('Skills saved.');
  expect(api).toHaveBeenLastCalledWith(
    expect.objectContaining({ path, method: 'PUT', body: { skillIds, was: [FORECASTING.id] } }),
  );
  expect(revalidatePath).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
});

it.each([
  ['conflict', /Someone else changed these skills/],
  ['unavailable', /We couldn’t confirm the change/],
])('keeps the edit and says why it was not saved: %s', async (kind, words) => {
  await show();
  await add('Negotiation');
  api.mockResolvedValueOnce({ ok: false, kind } as never);
  save();
  expect((await screen.findByRole('alert')).textContent).toMatch(words);
  expect(revalidatePath).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('button', { name: 'Remove Negotiation' })).toBeNull();
});

it('is not there in a company without skills', async () => {
  await show([]);
  expect(screen.queryByText('Skills')).toBeNull();
});

it.each(['chosen', 'all'])('says so when the %s skills could not be read', async (which) => {
  const refused = { ok: false, kind: 'unavailable' };
  const read = { ok: true, data: { items: [FORECASTING], nextCursor: null, skillIds: [] } };
  api.mockImplementation(({ path: asked }) =>
    Promise.resolve(((asked === path) === (which === 'chosen') ? refused : read) as never),
  );
  renderInTheme(<>{await loadSkillsCard(COURSE_ID)}</>);
  expect(screen.getByRole('group', { name: 'Skills' }).textContent).toMatch(/could not be loaded/);
  expect(screen.queryByRole('button', { name: /^Skills it supports/ })).toBeNull();
});
