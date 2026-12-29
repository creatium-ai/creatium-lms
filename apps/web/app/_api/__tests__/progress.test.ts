// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { aSummary, aTeam } from '../../../test/progress';
import { fetchAllLearnersCsv, fetchLearningSummary, fetchUnitProgress } from '../progress';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

function answering(body: unknown) {
  const send = vi.fn(async (_url: unknown) => new Response(JSON.stringify(body)));
  return { send, session: { token: 't', baseUrl: 'http://api.test', fetch: send as typeof fetch } };
}

it('asks for the summary of a period', async () => {
  const { send, session } = answering(aSummary());
  expect(await fetchLearningSummary('days=90', session)).toEqual({ ok: true, data: aSummary() });
  expect(send.mock.calls[0]?.[0]).toBe('http://api.test/progress/summary?days=90');
});

it('asks for a page of units', async () => {
  const page = { items: [aTeam()], nextCursor: null };
  const { send, session } = answering(page);
  expect(await fetchUnitProgress('limit=8', session)).toEqual({ ok: true, data: page });
  expect(send.mock.calls[0]?.[0]).toBe('http://api.test/progress/units?limit=8');
});

it('asks for the learners of every course as a file, of one team where one is chosen', async () => {
  const { send, session } = answering('file');
  await fetchAllLearnersCsv({ status: 'late', unit: 'u1' }, session);
  await fetchAllLearnersCsv({ status: 'all' }, session);
  expect(send.mock.calls.map(([url]) => url)).toEqual([
    'http://api.test/progress/learners/export?status=late&unit=u1',
    'http://api.test/progress/learners/export?status=all',
  ]);
});

it('gives up on a page of units that takes longer than it may', async () => {
  const never = vi.fn(
    (_url: unknown, request?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        request?.signal?.addEventListener('abort', () => reject(new Error('too slow')));
      }),
  );
  const session = { token: 't', baseUrl: 'http://api.test', fetch: never as typeof fetch };
  expect(await fetchUnitProgress('limit=8', session, 5)).toMatchObject({
    ok: false,
    kind: 'unavailable',
  });
});
