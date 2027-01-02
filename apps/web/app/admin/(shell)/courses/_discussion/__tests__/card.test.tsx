import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { callAdminApi } from '../../../../../_api/admin-call';
import { loadDiscussionCard } from '../load';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../../../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));
const api = vi.mocked(callAdminApi);
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const show = async () => renderInTheme(<>{await loadDiscussionCard(COURSE_ID)}</>);
const toggle = () => screen.queryByRole('switch');

describe('the discussion of a course', () => {
  it('has no card while Community is off', async () => {
    api.mockResolvedValue({ ok: false, kind: 'not_found' } as never);
    await show();
    expect(toggle()).toBeNull();
    expect(screen.queryByText('Discussion')).toBeNull();
  });

  it('is turned off at once, and opens while it is on', async () => {
    api.mockResolvedValue({ ok: true, data: { enabled: true, version: 0 } });
    await show();
    const open = screen.getByRole('link', { name: 'Open' });
    expect(open.getAttribute('href')).toBe(`/courses/${COURSE_ID}/discussion`);
    fireEvent.click(toggle()!);
    await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
    expect(api.mock.lastCall?.[0]).toMatchObject({
      method: 'PUT',
      path: `/courses/${COURSE_ID}/discussion`,
      body: { enabled: false, version: 0 },
    });
  });

  it('says so when somebody else was first', async () => {
    api.mockResolvedValueOnce({ ok: true, data: { enabled: false, version: 1 } });
    await show();
    expect(screen.queryByRole('link')).toBeNull();
    api.mockResolvedValueOnce({ ok: false, kind: 'conflict' } as never);
    fireEvent.click(toggle()!);
    expect((await screen.findByRole('alert')).textContent).toContain('Somebody else');
    expect(toggle()?.hasAttribute('disabled')).toBe(true);
  });
});
