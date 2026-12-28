// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aLibraryItem, LIBRARY_ITEM_ID as ID } from '../../../../../../../test/library';
import {
  changeLibraryItem,
  fetchLibraryItem,
  setLibraryItemArchived,
} from '../../../../../../_api/library';
import { ITEM_ERRORS } from '../../copy';
import { archiveItem, changeItem } from '../change-item';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../../_api/library', () => ({
  changeLibraryItem: vi.fn(),
  fetchLibraryItem: vi.fn(),
  setLibraryItemArchived: vi.fn(),
}));

const FAILED = { kind: 'failed', requestId: null };
const saved = { ok: true as const, data: aLibraryItem({ title: 'Prices' }) };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(changeLibraryItem).mockResolvedValue(saved);
  vi.mocked(setLibraryItemArchived).mockResolvedValue(saved);
});

describe('changing an item of the library', () => {
  it('sends the change and draws the library again', async () => {
    expect(await changeItem(ID, { title: 'Prices' })).toEqual({ kind: 'changed', title: 'Prices' });
    expect(changeLibraryItem).toHaveBeenCalledWith(ID, { title: 'Prices' });
    expect(revalidatePath).toHaveBeenCalledWith('/admin/courses/library');
  });

  it('reads the item again when someone else had changed it, and draws the library', async () => {
    vi.mocked(changeLibraryItem).mockResolvedValue({ ok: false, kind: 'conflict' });
    vi.mocked(fetchLibraryItem).mockResolvedValue(saved);
    expect(await changeItem(ID, { title: 'Mine' })).toMatchObject({
      kind: 'changed_elsewhere',
      latest: { id: ID, title: 'Prices', updatedAt: saved.data.updatedAt },
    });
    expect(fetchLibraryItem).toHaveBeenCalledWith(ID);
    expect(revalidatePath).toHaveBeenCalledWith('/admin/courses/library');
  });

  it('only says it was changed when the item cannot be read again', async () => {
    vi.mocked(changeLibraryItem).mockResolvedValue({ ok: false, kind: 'conflict' });
    vi.mocked(fetchLibraryItem).mockResolvedValue({ ok: false, kind: 'error', requestId: null });
    expect(await changeItem(ID, { title: 'Mine' })).toEqual({ kind: 'conflict' });
  });

  it.each([
    ['an id that is none', '../courses', { title: 'Prices' }],
    ['a field it does not have', ID, { owner: 'me' }],
    ['no change', ID, {}],
  ])('refuses %s and sends nothing', async (_, id, body) => {
    expect(await changeItem(id, body)).toEqual(FAILED);
    expect(changeLibraryItem).not.toHaveBeenCalled();
  });

  it('puts a refusal of the API on the field it names', async () => {
    vi.mocked(changeLibraryItem).mockResolvedValue({
      ok: false,
      kind: 'invalid',
      paths: ['body.title'],
    });
    expect(await changeItem(ID, { title: 'Prices' })).toEqual({
      kind: 'invalid',
      errors: { title: ITEM_ERRORS.title },
    });
  });

  it('says when the person may no longer do it', async () => {
    vi.mocked(changeLibraryItem).mockResolvedValue({ ok: false, kind: 'forbidden' });
    expect(await changeItem(ID, { title: 'Prices' })).toEqual({ kind: 'forbidden' });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('archiving and restoring an item', () => {
  it.each([true, false])('sends archived %s and draws the library again', async (archived) => {
    expect(await archiveItem(ID, archived)).toEqual({ kind: 'done' });
    expect(setLibraryItemArchived).toHaveBeenCalledWith(ID, archived);
    expect(revalidatePath).toHaveBeenCalledWith('/admin/courses/library');
  });

  it('refuses what is not an id or a yes or no', async () => {
    expect(await archiveItem('x', true)).toEqual(FAILED);
    expect(await archiveItem(ID, 'yes')).toEqual(FAILED);
    expect(setLibraryItemArchived).not.toHaveBeenCalled();
  });

  it('says why it did not happen', async () => {
    vi.mocked(setLibraryItemArchived).mockResolvedValue({ ok: false, kind: 'not_found' });
    expect(await archiveItem(ID, true)).toEqual({ kind: 'gone' });
  });
});
