import type { CourseBackup, CourseBackupSettings } from '@open-lms/contracts';
import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../../test/courses';
import { resetNavigation } from '../../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../../test/render';
import { leaveFor } from '../../../../../../_lms/leave';
import { entryByKey } from '../../../../../_menu/menu';
import { deleteBackupAction, saveBackupsAction } from '../../_actions';
import { CourseFilesScreen, type CourseFilesScreenProps } from '../CourseFilesScreen';

vi.mock('../../_actions', () => ({
  saveBackupsAction: vi.fn(),
  deleteBackupAction: vi.fn(),
}));
vi.mock('../../../../../../_lms/leave', () => ({ leaveFor: vi.fn() }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);

const OFF: CourseBackupSettings = {
  ...{ every: null, keep: null, available: true, nextAt: null, waiting: 0 },
  notMade: { count: 0, first: [] },
};
const WEEKLY: CourseBackupSettings = {
  ...OFF,
  ...{ every: 'weekly', keep: 4, nextAt: '2030-01-08T10:00:00.000Z' },
};
const FILE: CourseBackup = {
  id: '7f1c3a52-6a4e-4a53-9a7d-0a4d4f0c7b11',
  title: 'Fire safety',
  byteSize: 24 * 1024 ** 2,
  createdAt: '2029-12-31T10:00:00.000Z',
  courseGone: false,
};
const view = (rows: CourseBackup[]): CourseFilesScreenProps['view'] => ({
  ...{ kind: 'rows', state: { q: null, after: null }, rows, next: null, recovered: false },
});
const show = (props: Partial<CourseFilesScreenProps> = {}) =>
  renderInTheme(
    <CourseFilesScreen
      entry={entryByKey('course-files')}
      settings={WEEKLY}
      view={view([FILE])}
      refusedSearch={false}
      notDownloaded={null}
      mayTake
      {...props}
    />,
  );
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => userEvent.click(button(name));
const inQuestion = () => within(screen.getByRole('alertdialog'));
const asks = vi.fn<typeof fetch>();
const answer = (body: unknown, status = 200) =>
  asks.mockResolvedValueOnce(Response.json(body, { status }));
const keys = () =>
  asks.mock.calls.map(([url]) => new URL(String(url), 'https://lms.test').searchParams.get('key'));
async function restore() {
  await press(/^Restore Fire safety/);
  await userEvent.click(inQuestion().getByRole('button', { name: 'Restore' }));
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  resetNavigation('/admin/settings/course-files');
  vi.resetAllMocks();
  vi.stubGlobal('fetch', asks);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the choice', () => {
  it('is off at first, and says what the files never have', () => {
    show({ settings: OFF, view: view([]) });
    expect(button('Off').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/progress and their scores are never in it/)).toBeTruthy();
    expect(screen.getByText('No files yet')).toBeTruthy();
    expect(screen.queryByText(/replaces the oldest/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  });

  it('says that the oldest automatic file is replaced before it is turned on', async () => {
    show({ settings: OFF });
    await press('Monthly');
    expect(screen.getByText(/its next file replaces the oldest automatic one/)).toBeTruthy();
    expect(saveBackupsAction).not.toHaveBeenCalled();
    const settings = { ...WEEKLY, every: 'monthly' as const, waiting: 3 };
    vi.mocked(saveBackupsAction).mockResolvedValue({ kind: 'saved', settings });
    await press('Save changes');
    expect(saveBackupsAction).toHaveBeenCalledWith({ every: 'monthly', keep: 4 });
    expect(screen.getByText('Saved.')).toBeTruthy();
    expect(screen.getByText(/3 courses still wait for a file/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  });

  it('keeps what was chosen when it was not saved', async () => {
    show();
    vi.mocked(saveBackupsAction).mockRejectedValue(new TypeError('Failed to fetch'));
    await press('Off');
    await press('Save changes');
    expect(saveBackupsAction).toHaveBeenCalledWith({ every: null, keep: 4 });
    expect(screen.getByRole('alert').textContent).toMatch(/do not know whether this was saved/);
    expect(button('Save changes')).toBeTruthy();
  });

  it('names the courses that got no file, and why', () => {
    const first = [{ id: COURSE_ID, title: 'Long films', why: 'too_large' as const }];
    show({ settings: { ...WEEKLY, notMade: { count: 3, first } } });
    expect(screen.getByText(/3 courses got no new file this time/)).toBeTruthy();
    expect(screen.getByText(/^Long films: larger than one file can be/)).toBeTruthy();
    expect(screen.getByText('and 2 more courses')).toBeTruthy();
  });

  it('can only be turned off on a server with no place for files', () => {
    show({ settings: { ...OFF, available: false } });
    expect(screen.getByText(/no place to keep files/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Weekly' })).toBeNull();
    cleanup();
    show({ settings: { ...WEEKLY, available: false } });
    expect(button('Off')).toBeTruthy();
  });
});

describe('the files', () => {
  it('say their course, day and size, and one is saved by the browser', async () => {
    show();
    expect(screen.getByRole('heading', { name: 'Fire safety' })).toBeTruthy();
    expect(screen.getByText('24 MB')).toBeTruthy();
    await press(/^Download Fire safety/);
    expect(leaveFor).toHaveBeenCalledWith(`/admin-api/course-backups/${FILE.id}/file`);
  });

  it('are only taken by someone who manages courses', () => {
    show({ mayTake: false });
    expect(screen.getByRole('heading', { name: 'Fire safety' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Download|Restore/ })).toBeNull();
  });

  it('say when the course is gone for good', () => {
    show({ view: view([FILE, { ...FILE, id: COURSE_ID, title: 'Ice', courseGone: true }]) });
    const [there, gone] = screen.getAllByRole('listitem');
    expect(within(there as HTMLElement).queryByText(/deleted for good/)).toBeNull();
    expect(within(gone as HTMLElement).getByText('The course was deleted for good')).toBeTruthy();
  });

  it('are deleted one at a time, after a question', async () => {
    show({ mayTake: false });
    vi.mocked(deleteBackupAction).mockResolvedValueOnce('not_found').mockResolvedValue(null);
    const confirm = async () => {
      await press(/^Delete Fire safety/);
      await userEvent.click(inQuestion().getByRole('button', { name: 'Delete' }));
    };
    await press(/^Delete Fire safety/);
    expect(inQuestion().getByText(/This cannot be undone/)).toBeTruthy();
    await userEvent.click(inQuestion().getByRole('button', { name: 'Cancel' }));
    expect(deleteBackupAction).not.toHaveBeenCalled();
    await confirm();
    expect((await screen.findByRole('alert')).textContent).toMatch(/not here any more/);
    await confirm();
    expect(await screen.findByText('The file of “Fire safety” is deleted.')).toBeTruthy();
    expect(vi.mocked(deleteBackupAction).mock.calls).toEqual([[FILE.id], [FILE.id]]);
  });

  it('say why a download did not come', () => {
    show({ notDownloaded: 'not_found' });
    expect(screen.getByRole('alert').textContent).toMatch(/A newer one may have replaced it/);
  });

  it('become a new draft after a question', async () => {
    show();
    await press(/^Restore Fire safety/);
    expect(inQuestion().getByText(/No other course changes/)).toBeTruthy();
    expect(asks).not.toHaveBeenCalled();
    const toolsLeftOut = [{ module: 'Practice', title: 'Ask the tool' }];
    answer({ course: aCourse({ published: false }), toolsLeftOut });
    await userEvent.click(inQuestion().getByRole('button', { name: 'Restore' }));
    expect(await screen.findByText(/is there as a new draft/)).toBeTruthy();
    expect(screen.getByText('Ask the tool, in Practice')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Open the course' });
    expect(link.getAttribute('href')).toBe(`/admin/courses/${COURSE_ID}`);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('are asked for with the same key after a lost answer, and a new one after that', async () => {
    show();
    asks.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await restore();
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /you do not get the course twice/,
    );
    answer({ course: aCourse(), toolsLeftOut: [] });
    await restore();
    await screen.findByRole('link', { name: 'Open the course' });
    answer({ error: { code: 'forbidden' } }, 403);
    await restore();
    expect((await screen.findByRole('alert')).textContent).toMatch(/can no longer make courses/);
    const [first, second, third] = keys();
    expect(first).toMatch(/^[\da-f-]{36}$/);
    expect(second).toBe(first);
    expect(third).not.toBe(first);
  });
});

it('says why the settings could not be read', async () => {
  await act(async () => {
    show({ settings: { kind: 'unavailable', reason: 'network' } });
  });
  expect(screen.getByRole('heading', { level: 1, name: 'Course backups' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Weekly' })).toBeNull();
});
