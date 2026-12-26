import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FILE_ID, fileContent, SLIDES } from '../../../../../../test/lesson-files';
import { anItem, moduleId } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { FILE_COPY as F } from '../../_lesson-file/file-copy';
import type { SendFile } from '../../_lesson-file/send';
import { applyChange } from '../changes';
import { draftOf, sameDraft, savedOf, type Draft } from '../draft';
import { EDITOR_COPY as C } from '../editor-copy';
import { ModulesEditor } from '../ModulesEditor';

const { sendFile } = vi.hoisted(() => ({ sendFile: vi.fn<SendFile>() }));
vi.mock('../../_lesson-file/send', () => ({ sendFile }));
vi.mock('../../_library/pick/actions', () => ({ findItemsAction: vi.fn() }));
vi.mock('../../_cover/defaults', () => ({ DEFAULT_PICTURES: [] }));

const packages = { note: null, refresh: vi.fn(), ready: vi.fn(), take: vi.fn(), read: vi.fn() };
const OTHER = '99999999-9999-4999-8999-999999999902';
const START = draftOf({
  modules: [
    {
      id: moduleId(1),
      title: 'One',
      items: [anItem(1, 'What we charge', { content: fileContent(), started: true })],
    },
  ],
});
let latest: Draft = START;

function Held() {
  const [draft, setDraft] = useState(START);
  latest = draft;
  const apply = (change: Parameters<typeof applyChange>[1]) =>
    setDraft((now) => applyChange(now, change));
  return <ModulesEditor draft={draft} apply={apply} packages={packages} busy={false} />;
}
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const fromMenu = async (entry: string) => {
  await press(C.itemActions('What we charge'));
  await userEvent.click(screen.getByRole('menuitem', { name: entry }));
};
const dialog = () => within(screen.getByRole('dialog'));

beforeEach(() => {
  sendFile.mockReset();
  renderInTheme(<Held />);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('a file in a module', () => {
  it('says what type it is', () => {
    expect(document.querySelector('[data-item]')?.textContent).toContain('PDF');
  });

  it('opens in a new tab for its author', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await fromMenu(F.open);
    const [address, target] = open.mock.calls[0] ?? [];
    expect(address).toContain(`/admin-api/lesson-files/${FILE_ID}/file`);
    expect(target).toBe('_blank');
  });

  it('gets another name in the form, which asks for no link', async () => {
    await fromMenu(C.change);
    expect(dialog().queryByRole('textbox', { name: /Link/ })).toBeNull();
    const name = dialog().getByDisplayValue('What we charge');
    await userEvent.clear(name);
    await userEvent.type(name, 'Prices{Enter}');
    expect(latest[0]?.items[0]).toMatchObject({ title: 'Prices', content: fileContent() });
    // What it opens did not change, so it is not sent.
    expect(savedOf(latest, START)[0]?.items[0]).not.toHaveProperty('content');
  });

  it('gives its place and name to another file, also once people have opened it', async () => {
    const slides = fileContent({ fileId: OTHER, contentType: SLIDES, fileName: 'New.pptx' });
    sendFile.mockResolvedValue({ ok: true, file: slides.file });
    await fromMenu(F.replace);
    expect(dialog().getByText(C.replaceFileLead('What we charge'))).toBeTruthy();
    await userEvent.upload(
      document.querySelector<HTMLInputElement>('input[type="file"]')!,
      new File(['PK'], 'New.pptx'),
    );
    await userEvent.click(dialog().getByRole('button', { name: F.replaceButton }));
    expect(latest[0]?.items[0]).toMatchObject({ title: 'What we charge', content: slides });
    expect(savedOf(latest, START)[0]?.items[0]?.content).toEqual({ kind: 'file', fileId: OTHER });
  });
});

it('is the same file when only what is known of it differs', () => {
  const read = structuredClone(START) as Draft;
  Object.assign((read[0]?.items[0]?.content as ReturnType<typeof fileContent>).file, {
    uploadedAt: '2026-12-21T10:00:00.000Z',
  });
  expect(sameDraft(read, START)).toBe(true);
});
