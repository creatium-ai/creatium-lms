// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMcpConnection } from '../../../../../_api/mcp-connection';
import { assistantsCanChange, loadAssistants } from '../assistants';

vi.mock('../../../../../_api/mcp-connection', () => ({ fetchMcpConnection: vi.fn() }));

const url = 'https://learn.example.org/mcp';
const draft = { published: false };
type Answer = Awaited<ReturnType<typeof fetchMcpConnection>>;
const answer = (given: Answer) => vi.mocked(fetchMcpConnection).mockResolvedValue(given);

beforeEach(() => vi.mocked(fetchMcpConnection).mockReset());

describe('the assistants a course can be changed with', () => {
  it('can change a draft, and not yet a published course', () => {
    expect(assistantsCanChange(draft)).toBe(true);
    expect(assistantsCanChange({ published: true })).toBe(false);
  });

  it.each([[['claude', 'chatgpt']], [['claude']], [['chatgpt']]] as const)(
    'are those the company has on: %j',
    async (providers) => {
      answer({ ok: true, data: { enabled: true, url, providers: [...providers] } });
      expect(await loadAssistants(draft)).toEqual({ url, assistants: providers });
    },
  );

  it.each<[string, Answer]>([
    ['assistants are off', { ok: true, data: { enabled: false, url: null, providers: [] } }],
    ['each one is off', { ok: true, data: { enabled: true, url, providers: [] } }],
    [
      'there is no address',
      { ok: true, data: { enabled: true, url: null, providers: ['claude'] } },
    ],
    ['the answer did not come', { ok: false, kind: 'unavailable', reason: 'network' }],
  ])('are none when %s', async (_why, given) => {
    answer(given);
    expect(await loadAssistants(draft)).toBeNull();
  });

  it('are not asked for where they could not change the course', async () => {
    expect(await loadAssistants({ published: true })).toBeNull();
    expect(fetchMcpConnection).not.toHaveBeenCalled();
  });
});
