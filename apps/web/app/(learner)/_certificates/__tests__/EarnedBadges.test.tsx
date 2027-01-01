import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import type { Course } from '../../_learning/model';
import { CourseAward } from '../CourseAward';
import { EarnedBadges } from '../EarnedBadges';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const courseId = 'aaaabbbb-7faf-4904-8308-e9f1445c5315';
const PATH = `/learner-api/me/courses/${courseId}/badges`;
const COLORS = { mainColor: '#7A1F3D', accentColor: '#2F6FB0' };
const ITEM = { id: '11111111-1111-4111-8111-111111111111', name: 'First aid', shape: 'star' };
const send = vi.fn<(url: string) => Promise<Response>>();
const asked = () => send.mock.calls.map(([url]) => url);

beforeEach(() => {
  resetNavigation();
  send.mockReset();
  vi.stubGlobal('fetch', send);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the badges of a finished course', () => {
  it('are named in one line, in the colors of the company', async () => {
    send.mockResolvedValue(Response.json({ items: [ITEM], colors: COLORS }));
    const { container } = renderInTheme(<EarnedBadges courseId={courseId} />);
    expect(await screen.findByText('Badge: First aid')).toBeTruthy();
    const shape = container.querySelector('[data-shape="star"] path');
    expect(shape?.getAttribute('fill')).toBe(COLORS.mainColor);
    expect(asked()).toEqual([PATH]);
  });

  it.each([
    ['there is none', async () => Response.json({ items: [], colors: COLORS })],
    ['it is refused', async () => new Response(null, { status: 404 })],
    ['something else comes', async () => Response.json({ items: 'other' })],
    ['no answer comes', () => Promise.reject(new Error('offline'))],
  ])('say nothing when %s', async (_why, reply) => {
    send.mockImplementation(reply);
    const { container } = renderInTheme(<EarnedBadges courseId={courseId} />);
    await waitFor(() => expect(send).toHaveBeenCalled());
    await act(async () => undefined);
    expect(container.textContent).toBe('');
  });

  const award = (finishedOn: string | null) =>
    renderInTheme(
      <CourseAward course={{ id: courseId, finishedOn, renewing: null } as unknown as Course} />,
    );

  it('are there without a certificate, once the course is finished', async () => {
    send.mockImplementation(async (url) =>
      Response.json(url === PATH ? { items: [ITEM], colors: COLORS } : null),
    );
    award(null);
    expect(send).not.toHaveBeenCalled();
    cleanup();
    award('2026-12-31');
    expect(await screen.findByText('Badge: First aid')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Certificate' })).toBeNull();
  });
});
