import type { McpConnection } from '@open-lms/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { managerOfATeam, personWith } from '../../../../test/me';
import { loadMcpConnection } from '../../../_api/mcp-connection';
import { connectWay } from '../connect-way';

vi.mock('../../../_api/mcp-connection', () => ({ loadMcpConnection: vi.fn() }));

const on: McpConnection = {
  enabled: true,
  url: 'https://learn.example.org/mcp',
  providers: ['claude', 'chatgpt'],
};
const answer = (data: Partial<McpConnection> = {}) =>
  vi.mocked(loadMcpConnection).mockResolvedValue({ ok: true, data: { ...on, ...data } });
const OWN_PAGE = '/admin/connect';

beforeEach(() => void answer());

describe('the way to connect an assistant, in the profile menu', () => {
  it('leads whoever sets assistants up to the page with the switches', async () => {
    expect(await connectWay(personWith('admin'))).toEqual({
      label: 'Connect Claude or ChatGPT',
      names: 'Claude and ChatGPT',
      path: '/admin/settings/mcp',
    });
  });

  it.each([
    ['a creator', personWith('author')],
    ['a manager', personWith('manager')],
    ['an auditor', personWith('auditor')],
    ['the manager of one team', managerOfATeam()],
  ])('leads %s to a page of their own', async (_who, me) => {
    expect((await connectWay(me))?.path).toBe(OWN_PAGE);
  });

  it('names only the assistant that is on', async () => {
    answer({ providers: ['chatgpt'] });
    expect((await connectWay(personWith('author')))?.label).toBe('Connect ChatGPT');
  });

  it('is not there when there is nothing to connect', async () => {
    answer({ enabled: false, url: null, providers: [] });
    expect(await connectWay(personWith('author'))).toBeNull();
  });

  it('is not there when that could not be read', async () => {
    vi.mocked(loadMcpConnection).mockResolvedValue({
      ok: false,
      kind: 'unavailable',
      reason: 'network',
    });
    expect(await connectWay(personWith('author'))).toBeNull();
    vi.mocked(loadMcpConnection).mockRejectedValue(new Error('broken'));
    expect(await connectWay(personWith('author'))).toBeNull();
  });
});
