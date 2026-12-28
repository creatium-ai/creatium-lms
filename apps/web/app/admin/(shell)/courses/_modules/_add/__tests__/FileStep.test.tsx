import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLessonFile } from '../../../../../../../test/lesson-files';
import { renderInTheme } from '../../../../../../../test/render';
import { FILE_COPY as F } from '../../../_lesson-file/file-copy';
import type { FileEnd, SendFile } from '../../../_lesson-file/send';
import { applyChange } from '../../changes';
import { FIRST_DRAFT, savedOf, type Draft } from '../../draft';
import { EDITOR_COPY } from '../../editor-copy';
import { ModulesEditor } from '../../ModulesEditor';
import { ADD_COPY as C, TILE, TITLE } from '../add-copy';

const { sendFile } = vi.hoisted(() => ({ sendFile: vi.fn<SendFile>() }));
vi.mock('../../../_lesson-file/send', () => ({ sendFile }));
vi.mock('../../../_library/pick/actions', () => ({ findItemsAction: vi.fn() }));
vi.mock('../../../_cover/defaults', () => ({ DEFAULT_PICTURES: [] }));

const packages = { note: null, refresh: vi.fn(), ready: vi.fn(), take: vi.fn(), read: vi.fn() };
let latest: Draft = [];

function Held() {
  const [draft, setDraft] = useState(FIRST_DRAFT);
  latest = draft;
  const apply = (change: Parameters<typeof applyChange>[1]) =>
    setDraft((now) => applyChange(now, change));
  return <ModulesEditor draft={draft} apply={apply} packages={packages} busy={false} />;
}

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const press = (name: string | RegExp) => userEvent.click(button(name));
const nameField = () => screen.getByRole<HTMLInputElement>('textbox', { name: C.name });
const told = () => screen.getByRole('dialog').textContent;
const lessons = () => latest.flatMap(({ items }) => items);
const choose = (file: File) =>
  userEvent.upload(document.querySelector<HTMLInputElement>('input[type="file"]')!, file, {
    applyAccept: false,
  });
const PDF = new File(['%PDF-'], 'Price list.pdf');
const ends = (end: FileEnd) => sendFile.mockResolvedValueOnce(end);

/** An upload that waits until the test ends it. */
function held() {
  let end: (value: FileEnd) => void = () => undefined;
  let signal: AbortSignal | undefined;
  sendFile.mockImplementationOnce((_file, onSent, stop) => {
    signal = stop;
    onSent(2);
    return new Promise((resolve) => (end = resolve));
  });
  return { end: (value: FileEnd) => act(async () => end(value)), stopped: () => signal?.aborted };
}

beforeEach(async () => {
  sendFile.mockReset();
  renderInTheme(<Held />);
  await press(EDITOR_COPY.addItemTo('Untitled'));
  await userEvent.click(button(new RegExp(`^${TILE.file.name}`)));
});
afterEach(cleanup);

describe('a lesson that is a file', () => {
  it('is sent as soon as it is chosen, and added under the name of the file', async () => {
    expect(screen.getByRole('dialog', { name: TITLE.file })).toBeTruthy();
    expect(button(C.addFile).disabled).toBe(true);
    const upload = held();
    await choose(PDF);
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(nameField().value).toBe('Price list');
    expect(button(C.addFile).disabled).toBe(true);
    // The way back would leave it on its way.
    expect(screen.queryByRole('button', { name: C.back })).toBeNull();
    await upload.end({ ok: true, file: aLessonFile() });
    expect(told()).toContain('PDF, 2.3 MB');
    expect(button(C.back)).toBeTruthy();
    expect(told()).toContain('How it will look');
    expect(told()).toContain('Price list, in Untitled');

    await press(C.addFile);
    expect(lessons()).toMatchObject([
      { title: 'Price list', content: { kind: 'file', file: aLessonFile() } },
    ]);
    expect(savedOf(latest, FIRST_DRAFT)[0]?.items[0]?.content).toEqual({
      kind: 'file',
      fileId: aLessonFile().fileId,
    });
    // Ready for the next one.
    expect(told()).toContain('Price list added to Untitled.');
    expect(button(EDITOR_COPY.done)).toBeTruthy();
    expect(button(F.choose)).toBeTruthy();
    expect(nameField().value).toBe('');
  });

  it('keeps the name that was typed', async () => {
    ends({ ok: true, file: aLessonFile() });
    await userEvent.type(nameField(), 'What we charge');
    await choose(PDF);
    await press(C.addFile);
    expect(lessons()[0]?.title).toBe('What we charge');
  });

  it('is not sent when its name says it is something else', async () => {
    await choose(new File(['a'], 'notes.txt'));
    expect(told()).toContain(F.notTaken('notes.txt'));
    expect(sendFile).not.toHaveBeenCalled();
  });

  it.each([
    ['unsupported_file', /not a PDF, \.docx or \.pptx/, false],
    ['payload_too_large', /larger than this LMS takes/, false],
    ['storage_unavailable', /no room/, true],
    ['unreachable', /connection was lost/, true],
  ])('says why it was refused: %s', async (code, text, retry) => {
    ends({ ok: false, code });
    await choose(PDF);
    expect(told()).toContain('Price list.pdf was not added');
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: F.retry })).toHaveLength(retry ? 1 : 0);
    expect(button(C.addFile).disabled).toBe(true);
  });

  it('leads to the deleted courses when the storage is full', async () => {
    ends({ ok: false, code: 'company_storage_limit', limit: 500 });
    await choose(PDF);
    const deleted = screen.getByRole('link', { name: 'See deleted courses' });
    expect(deleted.getAttribute('href')).toBe('/admin/courses/deleted');
    expect(button(F.retry)).toBeTruthy();
  });

  it('is sent again by "Try again", without being chosen again', async () => {
    ends({ ok: false, code: 'unreachable' });
    ends({ ok: true, file: aLessonFile() });
    await choose(PDF);
    await press(F.retry);
    expect(sendFile.mock.calls.map(([file]) => file)).toEqual([PDF, PDF]);
    expect(button(C.addFile).disabled).toBe(false);
  });

  it('stops when it is canceled', async () => {
    const upload = held();
    await choose(PDF);
    await press(F.cancel);
    expect(upload.stopped()).toBe(true);
    expect(button(F.choose)).toBeTruthy();
    expect(screen.getAllByText(F.cancelled)).toBeTruthy();
  });

  it('is not said to leave nothing once all of it was sent', async () => {
    let end: (value: FileEnd) => void = () => undefined;
    sendFile.mockImplementationOnce((file, onSent) => {
      onSent(file.size);
      return new Promise((resolve) => (end = resolve));
    });
    await choose(PDF);
    await press(EDITOR_COPY.cancel);
    const question = screen.getByRole('alertdialog').textContent;
    expect(question).toContain('Close before the check is done?');
    expect(question).not.toContain('Nothing of it is kept');
    await act(async () => end({ ok: true, file: aLessonFile() }));
  });

  it('asks before the window closes over it, and then stops it', async () => {
    const upload = held();
    await choose(PDF);
    await press(EDITOR_COPY.cancel);
    expect(screen.getByRole('alertdialog').textContent).toContain(F.closing.sending.title);
    expect(upload.stopped()).toBe(false);
    await press('Close anyway');
    expect(upload.stopped()).toBe(true);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(lessons()).toEqual([]);
  });
});
