import type { CourseAnnouncement } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { revalidatePath } from 'next/cache';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import {
  addAnnouncement,
  changeAnnouncement,
  fetchAnnouncements,
  removeAnnouncement,
} from '../../../../../_api/course-announcements';
import { loadAnnouncementsCard } from '../load';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../../../../_api/course-announcements', () => ({
  addAnnouncement: vi.fn(),
  changeAnnouncement: vi.fn(),
  fetchAnnouncements: vi.fn(),
  removeAnnouncement: vi.fn(),
}));

const ID = 'a11a11a1-0000-4000-8000-000000000001';
const one = (more: Partial<CourseAnnouncement> = {}): CourseAnnouncement => ({
  id: ID,
  title: 'New lesson',
  text: 'See https://example.test/a.',
  createdAt: '2026-12-14T09:00:00.000Z',
  editedAt: null,
  sent: null,
  ...more,
});
const SENT = { at: '2026-12-14T09:00:00.000Z', recipients: 12, opened: 5 };
const lost = { ok: false, kind: 'unavailable', reason: 'network' } as const;

async function show(
  items = [one()],
  more: { published?: boolean; maySend?: boolean; next?: string } = {},
) {
  vi.mocked(fetchAnnouncements).mockResolvedValueOnce({
    ok: true,
    data: { items, nextCursor: more.next ?? null },
  });
  const course = aCourse({ id: COURSE_ID, published: more.published ?? true });
  renderInTheme(await loadAnnouncementsCard(course, more.maySend ?? true));
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const field = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const write = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const alert = async () => (await screen.findByRole('alert')).textContent;

beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(cleanup);

describe('the announcements of a course for its authors', () => {
  it('shows what was written, when, and what came of the one that was sent', async () => {
    await show([one({ sent: SENT, editedAt: SENT.at })]);
    const card = screen.getByRole('group', { name: 'Announcements' });
    expect(within(card).getByRole('heading', { name: 'New lesson' })).toBeTruthy();
    expect(within(card).getByRole('link').textContent).toBe('https://example.test/a');
    expect(card.textContent).toContain('14 Dec 2026, edited');
    expect(card.textContent).toContain('Sent to 12 people, 5 opened');
  });

  it('says nothing of a sending to who may not see the counts', async () => {
    await show([one({ sent: { at: SENT.at } })]);
    const card = screen.getByRole('group', { name: 'Announcements' });
    expect(card.textContent).toContain('14 Dec 2026');
    expect(card.textContent).not.toMatch(/sent|opened|unknown|undefined/i);
    press('Delete New lesson');
    expect(screen.getByText(/The notification that was sent stays/)).toBeTruthy();
  });

  it('says so when they cannot be loaded, and shows nothing to who may not', async () => {
    vi.mocked(fetchAnnouncements).mockResolvedValueOnce(lost);
    renderInTheme(await loadAnnouncementsCard(aCourse(), true));
    expect(screen.getByText('We could not load the announcements.')).toBeTruthy();
    vi.mocked(fetchAnnouncements).mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
    expect(await loadAnnouncementsCard(aCourse(), true)).toBeNull();
  });

  it('adds the next page', async () => {
    await show([one()], { next: 'after' });
    const older = one({ id: ID.replace(/1$/, '2'), title: 'Older' });
    vi.mocked(fetchAnnouncements).mockResolvedValueOnce({
      ok: true,
      data: { items: [older], nextCursor: null },
    });
    press('Show more');
    expect(await screen.findByRole('heading', { name: 'Older' })).toBeTruthy();
    expect(fetchAnnouncements).toHaveBeenLastCalledWith(COURSE_ID, 'after');
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });
});

describe('writing one', () => {
  it('sends it only when that is ticked', async () => {
    await show([]);
    press('Write');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Post' }).disabled).toBe(true);
    write('Title', '  New lesson ');
    write('Text', 'Look.');
    expect(screen.getByRole('checkbox').getAttribute('aria-checked') ?? 'false').toBe('false');
    vi.mocked(addAnnouncement).mockResolvedValueOnce({ ok: true, data: one() });
    press('Post');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(addAnnouncement).toHaveBeenCalledWith(COURSE_ID, {
      id: expect.any(String),
      title: 'New lesson',
      text: 'Look.',
      notify: false,
    });
    expect(revalidatePath).toHaveBeenCalled();
  });

  it('tries again with the same id after an answer was lost, and keeps the words', async () => {
    await show([]);
    press('Write');
    write('Title', 'New lesson');
    write('Text', 'Look.');
    fireEvent.click(screen.getByRole('checkbox'));
    vi.mocked(addAnnouncement).mockResolvedValueOnce(lost);
    press('Post');
    expect(await alert()).toContain('safe to try again');
    expect(field('Title').value).toBe('New lesson');
    vi.mocked(addAnnouncement).mockResolvedValueOnce({ ok: true, data: one({ sent: SENT }) });
    press('Post');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const [first, second] = vi.mocked(addAnnouncement).mock.calls;
    expect(first?.[1].notify).toBe(true);
    expect(second).toEqual(first);
  });

  it.each([
    [{ ok: false, kind: 'limit' }, 'daily limit'],
    [{ ok: false, kind: 'conflict', paths: ['body.notify'] }, 'not published'],
    [{ ok: false, kind: 'conflict', paths: ['body.id'] }, 'without your last changes'],
    [{ ok: false, kind: 'forbidden' }, 'permission'],
  ] as const)('says why it was not posted (%#)', async (answer, words) => {
    await show([]);
    press('Write');
    write('Title', 'New lesson');
    write('Text', 'Look.');
    vi.mocked(addAnnouncement).mockResolvedValueOnce({ ...answer } as never);
    press('Post');
    expect(await alert()).toContain(words);
  });

  it('offers no notification to who may not send them', async () => {
    await show([], { maySend: false });
    press('Write');
    expect(screen.queryByRole('checkbox')).toBeNull();
    write('Title', 'New lesson');
    write('Text', 'Look.');
    vi.mocked(addAnnouncement).mockResolvedValueOnce({ ok: true, data: one() });
    press('Post');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(vi.mocked(addAnnouncement).mock.calls[0]?.[1].notify).toBe(false);
  });

  it('cannot be sent for a draft', async () => {
    await show([], { published: false });
    press('Write');
    expect(screen.getByRole<HTMLInputElement>('checkbox').disabled).toBe(true);
    expect(screen.getByText('Publish the course first.')).toBeTruthy();
  });
});

describe('changing one', () => {
  it('sends what was seen before, and offers no notification', async () => {
    await show([one({ sent: SENT })]);
    press('Edit New lesson');
    expect(screen.queryByRole('checkbox')).toBeNull();
    write('Title', 'Newer');
    vi.mocked(changeAnnouncement).mockResolvedValueOnce({ ok: false, kind: 'conflict' });
    press('Save');
    expect(await alert()).toContain('Someone else changed this');
    expect(changeAnnouncement).toHaveBeenCalledWith(COURSE_ID, ID, {
      title: 'Newer',
      text: one().text,
      was: { title: one().title, text: one().text },
    });
  });

  it('is deleted after a question, also when it was gone already', async () => {
    await show([one({ sent: SENT })]);
    press('Delete New lesson');
    expect(screen.getByText(/The notification that was sent stays/)).toBeTruthy();
    expect(removeAnnouncement).not.toHaveBeenCalled();
    vi.mocked(removeAnnouncement).mockResolvedValueOnce({ ok: false, kind: 'not_found' });
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }),
    );
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(removeAnnouncement).toHaveBeenCalledWith(COURSE_ID, ID);
  });
});
