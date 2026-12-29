import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLessonFile, FILE_ID, fileContent } from '../../../../../../../test/lesson-files';
import { resetNavigation } from '../../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../../test/render';
import { FILE_COPY as F } from '../../../_lesson-file/file-copy';
import type { SendFile } from '../../../_lesson-file/send';
import { LibraryScreen } from '../../LibraryScreen';
import type { LibraryCard, LibraryView } from '../../load';

const actions = vi.hoisted(() => ({ changeItemAction: vi.fn(), archiveItemAction: vi.fn() }));
const { sendFile } = vi.hoisted(() => ({ sendFile: vi.fn<SendFile>() }));
vi.mock('../../../_lesson-file/send', () => ({ sendFile }));
vi.mock('../actions', () => actions);
vi.mock('../../actions', () => ({ addItemAction: vi.fn() }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);

const OTHER = '99999999-9999-4999-8999-999999999902';
const STATE = { q: null, type: null, after: null, all: false, archived: false };
const CARD: LibraryCard = {
  id: '1',
  title: 'Price list',
  description: null,
  kind: 'file',
  content: fileContent(),
  fileType: 'application/pdf',
  thumbnailUrl: null,
  usedInCourses: 2,
  updatedAt: '2026-12-02T10:00:00.000Z',
};
const choose = async (name: string) => {
  await userEvent.click(screen.getByRole('button', { name: 'Actions for Price list' }));
  await userEvent.click(screen.getByRole('menuitem', { name }));
};
const dialog = () => within(screen.getByRole('dialog'));

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  resetNavigation('/admin/courses/library');
  vi.clearAllMocks();
  const rest = { state: STATE, next: null, recovered: false, total: 1 };
  const view: LibraryView = { kind: 'rows', rows: [CARD], ...rest };
  renderInTheme(<LibraryScreen view={view} />);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('a file of the library', () => {
  it('cannot be let go of while its new file is being saved', async () => {
    sendFile.mockResolvedValue({ ok: true, file: aLessonFile({ fileId: OTHER }) });
    let answer: (end: unknown) => void = () => undefined;
    actions.changeItemAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await choose(F.replace);
    await userEvent.upload(
      document.querySelector<HTMLInputElement>('input[type="file"]')!,
      new File(['%PDF-'], 'New.pdf'),
    );
    await userEvent.click(dialog().getByRole('button', { name: F.replaceButton }));
    const isOff = (name: string) =>
      dialog().getByRole<HTMLButtonElement>('button', { name }).disabled;
    expect([isOff('Cancel'), isOff(F.another)]).toEqual([true, true]);
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeTruthy();

    answer({ kind: 'unreachable' });
    await waitFor(() => expect([isOff('Cancel'), isOff(F.another)]).toEqual([false, false]));
  });

  it('opens in a new tab', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await choose(F.open);
    expect(open.mock.calls[0]?.[0]).toContain(`/admin-api/lesson-files/${FILE_ID}/file`);
  });

  it('gets another name without its file being sent', async () => {
    actions.changeItemAction.mockResolvedValue({ kind: 'changed', title: 'Prices' });
    await choose('Edit');
    const title = dialog().getByRole('textbox', { name: /^Title/ });
    expect(dialog().queryByRole('textbox', { name: /^Link/ })).toBeNull();
    await userEvent.clear(title);
    await userEvent.type(title, 'Prices');
    await userEvent.click(dialog().getByRole('button', { name: 'Save' }));
    expect(actions.changeItemAction).toHaveBeenCalledWith('1', {
      title: 'Prices',
      seenUpdatedAt: CARD.updatedAt,
    });
  });

  it('is replaced as it was read, and after someone else changed it, as it now is', async () => {
    const newer = { ...CARD, updatedAt: '2026-12-03T10:00:00.000Z' };
    sendFile.mockResolvedValue({ ok: true, file: aLessonFile({ fileId: OTHER }) });
    actions.changeItemAction
      .mockResolvedValueOnce({ kind: 'changed_elsewhere', latest: newer })
      .mockResolvedValueOnce({ kind: 'changed', title: 'Price list' });
    await choose(F.replace);
    await userEvent.upload(
      document.querySelector<HTMLInputElement>('input[type="file"]')!,
      new File(['%PDF-'], 'New.pdf'),
    );
    const replace = () => dialog().getByRole('button', { name: F.replaceButton });
    await userEvent.click(replace());
    expect(dialog().getByText(/Replace it again/)).toBeTruthy();
    await userEvent.click(replace());
    const content = { kind: 'file', fileId: OTHER };
    expect(actions.changeItemAction.mock.calls).toEqual([
      ['1', { content, seenUpdatedAt: CARD.updatedAt }],
      ['1', { content, seenUpdatedAt: newer.updatedAt }],
    ]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
