// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { revalidatePath } from 'next/cache';
import { changeBackupSettings, deleteBackup } from '../../../../../_api/course-backups';
import { deleteFile } from '../_delete';
import { downloadRefusal, filesQuery, notDownloadedPath, parseFilesState } from '../_paths';
import { saveBackups } from '../_save';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/course-backups', () => ({
  changeBackupSettings: vi.fn(),
  deleteBackup: vi.fn(),
}));
const change = vi.mocked(changeBackupSettings);
const WEEKLY = { every: 'weekly', keep: 4 } as const;

beforeEach(() => vi.resetAllMocks());

describe('the address of the course files', () => {
  it('carries a search and a page to the API', () => {
    expect(filesQuery(parseFilesState({ q: ' fire ', after: 'next' }))).toBe(
      'limit=25&search=fire&cursor=next',
    );
    expect(filesQuery(parseFilesState({}))).toBe('limit=25');
  });

  it('says why a file did not come', () => {
    const address = new URL(notDownloadedPath('not_found'), 'https://lms.example.test');
    expect(address.pathname).toBe('/admin/settings/course-files');
    expect(downloadRefusal(Object.fromEntries(address.searchParams))).toBe('not_found');
    expect(downloadRefusal({})).toBeNull();
  });
});

it('deletes one file by its id, and reads the list again', async () => {
  const id = '7f1c3a52-6a4e-4a53-9a7d-0a4d4f0c7b11';
  vi.mocked(deleteBackup).mockResolvedValue({ ok: true, data: null });
  expect(await deleteFile(id)).toBeNull();
  expect(deleteBackup).toHaveBeenCalledWith(id);
  expect(revalidatePath).toHaveBeenCalledWith('/admin/settings/course-files');
  expect(await deleteFile('../settings')).toBe('not_found');
  expect(deleteBackup).toHaveBeenCalledTimes(1);
});

describe('saving the choice', () => {
  it('answers with how it stands now', async () => {
    const settings = { ...WEEKLY, available: true, nextAt: null, waiting: 3 };
    const data = { ...settings, notMade: { count: 0, first: [] } };
    change.mockResolvedValue({ ok: true, data });
    expect(await saveBackups(WEEKLY)).toEqual({ kind: 'saved', settings: data });
    expect(change).toHaveBeenCalledWith(WEEKLY);
  });

  it.each([{ ...WEEKLY, keep: 0 }, { ...WEEKLY, keep: 13 }, { every: 'daily', keep: 1 }, null])(
    'sends nothing of %j',
    async (input) => {
      expect(await saveBackups(input)).toMatchObject({ kind: 'refused', reason: 'failed' });
      expect(change).not.toHaveBeenCalled();
    },
  );

  it.each([
    [{ kind: 'forbidden' }, 'not_allowed', null],
    [{ kind: 'unavailable', reason: 'network' }, 'unreachable', null],
    [{ kind: 'error', requestId: 'r-1' }, 'failed', 'r-1'],
  ] as const)('says why it was not saved (%j)', async (failure, reason, requestId) => {
    change.mockResolvedValue({ ok: false, ...failure });
    expect(await saveBackups(WEEKLY)).toEqual({ kind: 'refused', reason, requestId });
  });
});
