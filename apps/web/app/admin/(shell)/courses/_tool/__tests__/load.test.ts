// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../../../../test/me';
import { loadLessonTools, loadToolChoices } from '../load';

const api = vi.hoisted(() => ({ fetchToolChoices: vi.fn() }));
vi.mock('../../../../../_api/lti-tools', () => api);
const who = vi.hoisted(() => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_api/me', () => who);

const COACH = { id: '3f0a6f52-8a43-4c1c-9d0f-5d8c1b0f7a11', name: 'Practice coach' };

it('gives the tools to choose from', async () => {
  api.fetchToolChoices.mockResolvedValue({ ok: true, data: { items: [COACH] } });
  expect(await loadToolChoices()).toEqual({ kind: 'list', tools: [COACH] });
});

it('says that tools are off, and still names those a course has', async () => {
  api.fetchToolChoices.mockResolvedValue({ ok: true, data: { items: [COACH], isOff: true } });
  expect(await loadToolChoices()).toEqual({ kind: 'list', tools: [COACH], isOff: true });
  api.fetchToolChoices.mockResolvedValue({ ok: true, data: { items: [], isOff: true } });
  expect(await loadLessonTools()).toEqual({ kind: 'list', tools: [], isOff: true });
});

it('says why there is no list', async () => {
  api.fetchToolChoices.mockResolvedValue({ ok: false, kind: 'error', requestId: 'req-7' });
  expect(await loadToolChoices()).toEqual({
    kind: 'problem',
    problem: { kind: 'error', requestId: 'req-7' },
  });
});

describe('the tools for a lesson', () => {
  it('are the same ones', async () => {
    api.fetchToolChoices.mockResolvedValue({ ok: true, data: { items: [COACH] } });
    expect(await loadLessonTools()).toEqual({ kind: 'list', tools: [COACH] });
    expect(who.loadMe).not.toHaveBeenCalled();
  });

  it.each([
    ['admin', '/admin/settings/outside-tools'],
    ['author', null],
  ] as const)(
    'are added in Settings when there are none, by who may: %s',
    async (role, settings) => {
      api.fetchToolChoices.mockResolvedValue({ ok: true, data: { items: [] } });
      who.loadMe.mockResolvedValue(signedInAs(role));
      expect(await loadLessonTools()).toEqual({ kind: 'none', settings });
    },
  );
});
