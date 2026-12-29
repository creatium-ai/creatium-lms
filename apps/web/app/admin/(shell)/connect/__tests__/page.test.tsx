import type { McpConnection } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../../../test/me';
import { resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { loadMcpConnection } from '../../../../_api/mcp-connection';
import { loadMe } from '../../../../_api/me';
import ConnectPage, { generateMetadata } from '../page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../_api/brand', () => ({ loadBrand: vi.fn(async () => ({ name: 'Example' })) }));
vi.mock('../../../../_api/mcp-connection', () => ({ loadMcpConnection: vi.fn() }));

const ALL_OFF = 'Your company has turned off everything your role could use here.';
const NONE = 'Claude and ChatGPT are not available to you here.';
const on: McpConnection = {
  enabled: true,
  url: 'https://learn.example.org/mcp',
  providers: ['claude', 'chatgpt'],
  groups: [
    { id: 'learning', tools: [{ name: 'a', label: 'Your progress', does: 'reads' }] },
    { id: 'courses', tools: [{ name: 'b', label: 'List courses', does: 'reads' }] },
  ],
};
const AGAIN = 'If you connected earlier, connect again so it can change draft courses.';
const answer = (data: Partial<McpConnection> = {}) =>
  vi.mocked(loadMcpConnection).mockResolvedValue({ ok: true, data: { ...on, ...data } });
const open = async () => renderInTheme(await ConnectPage());
const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const cards = () => screen.queryAllByRole('heading', { level: 2 }).map((one) => one.textContent);

beforeEach(() => {
  resetNavigation();
  vi.mocked(loadMe).mockResolvedValue(signedInAs('author'));
  answer();
});
afterEach(cleanup);

describe('the page where a person connects an assistant of their own', () => {
  it('has the link with its steps, then the tools they have, and no switch', async () => {
    await open();
    expect(title()).toBe('Claude and ChatGPT');
    expect(screen.getByText('Ask them about your learning and your work here.')).toBeTruthy();
    expect(cards()).toEqual(['Connect once', 'What Claude and ChatGPT can do for you']);
    expect(screen.getByText('Own learning')).toBeTruthy();
    expect(screen.getByText('Courses')).toBeTruthy();
    expect(screen.queryByText('People and teams')).toBeNull();
    expect(screen.queryAllByRole('switch')).toEqual([]);
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('href')).toBe('/admin');
  });

  it('has for an auditor the groups about people, and no courses', async () => {
    vi.mocked(loadMe).mockResolvedValue(signedInAs('auditor'));
    const tools = [{ name: 'c', label: 'Find people', does: 'reads' as const }];
    answer({
      groups: (['learning', 'people', 'progress'] as const).map((id) => ({ id, tools })),
    });
    await open();
    expect(screen.getByText('People and teams')).toBeTruthy();
    expect(screen.getByText('Progress and reports')).toBeTruthy();
    expect(screen.queryByText('Courses')).toBeNull();
    expect(screen.queryAllByRole('switch')).toEqual([]);
  });

  it('names only the assistant that is on: heading, tools and browser tab', async () => {
    answer({ providers: ['chatgpt'] });
    await open();
    expect(title()).toBe('ChatGPT');
    expect(screen.getByText('Ask ChatGPT about your learning and your work here.')).toBeTruthy();
    expect(cards()).toEqual(['Connect once', 'What ChatGPT can do for you']);
    expect((await generateMetadata()).title).toMatch(/^ChatGPT(?! and)/);
  });

  it('keeps both names on the tab where both are on, or nothing is', async () => {
    expect((await generateMetadata()).title).toMatch(/^Claude and ChatGPT/);
    answer({ enabled: false, url: null, providers: [] });
    expect((await generateMetadata()).title).toMatch(/^Claude and ChatGPT/);
  });

  it('lists no tools where an older API names none', async () => {
    answer({ groups: undefined });
    await open();
    expect(cards()).toEqual(['Connect once']);
  });

  it('says how someone who connected earlier gets to change drafts too', async () => {
    answer({ writes: true });
    await open();
    expect(screen.getByText(AGAIN)).toBeTruthy();
  });

  it.each([
    ['they may not change drafts with one', false],
    ['an older API does not say', undefined],
  ])('says nothing of that where %s', async (_why, writes) => {
    answer({ writes });
    await open();
    expect(screen.getByText('Connect once')).toBeTruthy();
    expect(screen.queryByText(/connect again/i)).toBeNull();
  });

  it('says plainly that the company has turned off every group of theirs', async () => {
    answer({ groups: [] });
    await open();
    expect(cards()).toEqual(['Connect once', 'What Claude and ChatGPT can do for you']);
    expect(screen.getByText(ALL_OFF)).toBeTruthy();
    expect(screen.queryAllByRole('list', { name: /tools/ })).toEqual([]);
  });

  it('says in one sentence that there is nothing to connect', async () => {
    answer({ enabled: false, url: null, providers: [] });
    await open();
    expect(title()).toBe('Claude and ChatGPT');
    expect(screen.getByText(NONE)).toBeTruthy();
    expect(screen.queryByText('Connect once')).toBeNull();
  });

  it('does not say so when it could not be read', async () => {
    vi.mocked(loadMcpConnection).mockResolvedValue({
      ok: false,
      kind: 'unavailable',
      reason: 'network',
    });
    await open();
    expect(screen.getByText('We could not reach the server')).toBeTruthy();
    expect(screen.queryByText(NONE)).toBeNull();
  });
});
