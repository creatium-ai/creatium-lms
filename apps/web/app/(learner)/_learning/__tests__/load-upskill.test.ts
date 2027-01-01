// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { callApi } from '../../../_api/call';
import { loadUpskill } from '../load';

vi.mock('../../../_api/call', () => ({ callApi: vi.fn() }));
vi.mock('../../_home/uses-sample', () => ({ usesSample: () => false }));

const SKILL = '6e6e6e6e-0000-4000-8000-000000000003';
const PROFILE = { skills: [{ skillId: SKILL, name: 'Negotiation', level: 2 }] };
const COURSE = { id: 'a', title: 'Price talks', state: 'completed', completedOn: '2026-12-08' };
const refusal = (code: string) => ({ ok: false, failure: { code, status: 0, requestId: null } });

const answer = (courses: object) =>
  vi
    .mocked(callApi)
    .mockImplementation(({ path }) =>
      Promise.resolve((path === '/me/profile' ? { ok: true, data: PROFILE } : courses) as never),
    );

beforeEach(() => {
  vi.mocked(callApi).mockReset();
});

it('opens a skill with the person’s courses for it', async () => {
  answer({ ok: true, data: { courses: [COURSE] } });
  expect(await loadUpskill(SKILL)).toMatchObject({
    ok: true,
    data: { standing: { level: 2 }, courses: [{ id: 'a', text: 'Completed Dec 8, 2026' }] },
  });
  expect(callApi).toHaveBeenCalledWith(
    expect.objectContaining({ path: `/me/skills/${SKILL}/courses` }),
  );
});

it('does not say there are no courses when they could not be read', async () => {
  answer(refusal('unexpected'));
  expect(await loadUpskill(SKILL)).toMatchObject({
    ok: true,
    data: { standing: { level: 2 }, courses: [], coursesFailed: true },
  });
  // An API that is not updated yet has no such address.
  answer(refusal('not_found'));
  const { data } = (await loadUpskill(SKILL)) as { data?: object };
  expect(data).toMatchObject({ courses: [] });
  expect(data).not.toHaveProperty('coursesFailed');
});

it('asks for no courses of an address that is no skill’s', async () => {
  answer({ ok: true, data: { courses: [COURSE] } });
  expect(await loadUpskill('negotiation')).toEqual({ ok: true, data: undefined });
  expect(callApi).toHaveBeenCalledOnce();
});
