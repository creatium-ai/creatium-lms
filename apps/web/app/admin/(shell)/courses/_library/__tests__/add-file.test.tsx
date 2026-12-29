import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLessonFile, FILE_ID, fileContent, WORD } from '../../../../../../test/lesson-files';
import { aLibraryItem } from '../../../../../../test/library';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import type { SendFile } from '../../_lesson-file/send';
import { LibraryScreen } from '../LibraryScreen';
import { toLibraryCard } from '../load';

const actions = vi.hoisted(() => ({ addItemAction: vi.fn() }));
const { sendFile } = vi.hoisted(() => ({ sendFile: vi.fn<SendFile>() }));
vi.mock('../../_lesson-file/send', () => ({ sendFile }));
vi.mock('../../../../../_api/library', () => ({ fetchLibrary: vi.fn() }));
vi.mock('../actions', () => actions);
vi.mock('../change/actions', () => ({ changeItemAction: vi.fn(), archiveItemAction: vi.fn() }));
vi.mock('../../_cover/defaults', () => ({ DEFAULT_PICTURES: [] }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);

const STATE = { q: null, type: null, after: null, all: false, archived: false };
const rows = [
  toLibraryCard(aLibraryItem({ title: 'Call notes', content: fileContent({ contentType: WORD }) })),
];
const dialog = () => within(screen.getByRole('dialog', { name: 'Add a file' }));
const add = () => dialog().getByRole<HTMLButtonElement>('button', { name: 'Add to library' });
const title = () => dialog().getByRole<HTMLInputElement>('textbox', { name: /^Title/ });
const choose = () =>
  userEvent.upload(
    document.querySelector<HTMLInputElement>('input[type="file"]')!,
    new File(['%PDF-'], 'Price list.pdf'),
  );

beforeEach(async () => {
  Element.prototype.scrollIntoView = vi.fn();
  resetNavigation('/admin/courses/library');
  vi.clearAllMocks();
  const view = {
    kind: 'rows',
    state: STATE,
    rows,
    next: null,
    recovered: false,
    total: 1,
  } as const;
  renderInTheme(<LibraryScreen view={view} refusedSearch={false} />);
  await userEvent.click(screen.getByRole('button', { name: 'Add to library' }));
  await userEvent.click(screen.getByRole('button', { name: /^File ?PDF/ }));
});
afterEach(cleanup);

describe('a file in the library', () => {
  it('is shown by its type, and has a filter of its own', async () => {
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('list', { name: 'Library' }).textContent).toContain('Word');
    const filter = within(screen.getByRole('group', { name: 'Type' }));
    expect(filter.getByRole('button', { name: 'Files' })).toBeTruthy();
  });

  it('is sent once it is chosen, and added with its name', async () => {
    sendFile.mockResolvedValue({ ok: true, file: aLessonFile() });
    actions.addItemAction.mockResolvedValue({ kind: 'added', title: 'Price list' });
    expect(add().disabled).toBe(true);
    await choose();
    expect(title().value).toBe('Price list');
    await userEvent.click(add());
    expect(actions.addItemAction.mock.calls[0]?.[0]).toMatchObject({
      kind: 'file',
      fileId: FILE_ID,
      title: 'Price list',
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('takes no other file while it is being added', async () => {
    sendFile.mockResolvedValue({ ok: true, file: aLessonFile() });
    actions.addItemAction.mockReturnValue(new Promise(() => undefined));
    await choose();
    const another = () =>
      dialog().getByRole<HTMLButtonElement>('button', { name: 'Choose another' });
    expect(another().disabled).toBe(false);
    await userEvent.click(add());
    expect(another().disabled).toBe(true);
  });

  it('keeps a title someone typed', async () => {
    sendFile.mockResolvedValue({ ok: true, file: aLessonFile() });
    await userEvent.type(title(), 'Prices');
    await choose();
    expect(title().value).toBe('Prices');
  });

  it('says why it was refused, and cannot be added', async () => {
    sendFile.mockResolvedValue({ ok: false, code: 'storage_unavailable' });
    await choose();
    expect(dialog().getByText(/no room/)).toBeTruthy();
    expect(dialog().getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(add().disabled).toBe(true);
  });
});
