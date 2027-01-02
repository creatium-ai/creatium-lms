import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { communityPosts } from '../../../_api/community';
import { type Me } from '../../../_api/me';
import { loadDiscussionLink } from '../DiscussionLink';

vi.mock('../../../_api/community', () => ({ communityPosts: vi.fn() }));
const courseId = '44444444-3333-4444-8555-666666666666';
const show = async (me: Partial<Me>) =>
  renderInTheme(<>{await loadDiscussionLink(me as Me, courseId)}</>);
const link = () => screen.queryByRole('link', { name: 'Discussion' });
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it('leads to the discussion of the course', async () => {
  vi.mocked(communityPosts).mockResolvedValue({ ok: true } as never);
  await show({ hasCommunity: true });
  expect(link()?.getAttribute('href')).toBe(`/courses/${courseId}/discussion`);
});

it('asks for nothing while Community is off', async () => {
  await show({});
  expect(link()).toBeNull();
  expect(communityPosts).not.toHaveBeenCalled();
});

it('is left out when the course has none, and never breaks the page', async () => {
  vi.mocked(communityPosts).mockResolvedValueOnce({ ok: false } as never);
  await show({ hasCommunity: true });
  expect(link()).toBeNull();
  vi.mocked(communityPosts).mockRejectedValueOnce(new Error('No answer'));
  await show({ hasCommunity: true });
  expect(link()).toBeNull();
});
