// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { loadToolChoices } from '../load';

const api = vi.hoisted(() => ({ fetchToolChoices: vi.fn() }));
vi.mock('../../../../../_api/lti-tools', () => api);

const COACH = { id: '3f0a6f52-8a43-4c1c-9d0f-5d8c1b0f7a11', name: 'Practice coach' };

it('gives the tools to choose from', async () => {
  api.fetchToolChoices.mockResolvedValue({ ok: true, data: { items: [COACH] } });
  expect(await loadToolChoices()).toEqual({ kind: 'list', tools: [COACH] });
});

it('says why there is no list', async () => {
  api.fetchToolChoices.mockResolvedValue({ ok: false, kind: 'error', requestId: 'req-7' });
  expect(await loadToolChoices()).toEqual({
    kind: 'problem',
    problem: { kind: 'error', requestId: 'req-7' },
  });
});
