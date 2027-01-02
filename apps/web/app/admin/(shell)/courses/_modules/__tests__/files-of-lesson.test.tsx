import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLessonFile, FILE_ID, fileContent, SLIDES } from '../../../../../../test/lesson-files';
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
const DECK = aLessonFile({ fileId: OTHER, fileName: 'Deck.pptx', contentType: SLIDES });
const NAME = 'What we charge';
const startWith = (content: object): Draft =>
  draftOf({
    modules: [
      {
        id: moduleId(1),
        title: 'One',
        items: [anItem(1, NAME, { content: { ...fileContent(), ...content } })],
      },
    ],
  });
const ALONE = startWith({});
const BOTH = startWith({ more: [DECK] });
let latest: Draft;

function Held({ start }: { start: Draft }) {
  const [draft, setDraft] = useState(start);
  latest = draft;
  const apply = (change: Parameters<typeof applyChange>[1]) =>
    setDraft((now) => applyChange(now, change));
  return <ModulesEditor draft={draft} apply={apply} packages={packages} busy={false} />;
}
const choose = async (menu: string, entry: string) => {
  await userEvent.click(screen.getByRole('button', { name: menu }));
  await userEvent.click(screen.getByRole('menuitem', { name: entry }));
};
const dialog = () => within(screen.getByRole('dialog'));
const save = () => userEvent.click(dialog().getByRole('button', { name: F.several.save }));
const sent = (start: Draft) => savedOf(latest, start)[0]?.items[0]?.content;

beforeEach(() => sendFile.mockReset());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the files of one lesson', () => {
  it('get one more, which goes to the end', async () => {
    sendFile.mockResolvedValue({ ok: true, file: DECK });
    renderInTheme(<Held start={ALONE} />);
    await choose(C.itemActions(NAME), F.addMore);
    await userEvent.upload(
      document.querySelector<HTMLInputElement>('input[type="file"]')!,
      new File(['PK'], 'Deck.pptx'),
    );
    expect(await dialog().findByText('Deck.pptx')).toBeTruthy();
    await save();
    expect(sent(ALONE)).toEqual({ kind: 'file', fileId: FILE_ID, moreFileIds: [OTHER] });
    expect(document.querySelector('[data-item]')?.textContent).toContain('2 files');
  });

  it('get another order', async () => {
    renderInTheme(<Held start={BOTH} />);
    await choose(C.itemActions(NAME), F.changeFiles);
    await choose(F.several.actions('Deck.pptx'), C.up);
    await save();
    expect(sent(BOTH)).toEqual({ kind: 'file', fileId: OTHER, moreFileIds: [FILE_ID] });
  });

  it('say so when only one is left, and the last one cannot go', async () => {
    renderInTheme(<Held start={BOTH} />);
    await choose(C.itemActions(NAME), F.changeFiles);
    await choose(F.several.actions('Deck.pptx'), F.several.remove);
    await userEvent.click(
      dialog().getByRole('button', { name: F.several.actions('Price list.pdf') }),
    );
    const last = screen.getByRole('menuitem', { name: F.several.remove });
    expect(last.getAttribute('aria-disabled')).toBe('true');
    await userEvent.keyboard('{Escape}');
    await save();
    expect(sent(BOTH)).toEqual({ kind: 'file', fileId: FILE_ID, moreFileIds: [] });
  });

  it('are another lesson when one of them is another', () => {
    expect(sameDraft(ALONE, BOTH)).toBe(false);
    expect(sameDraft(BOTH, startWith({ more: [{ ...DECK, fileName: 'Renamed.pptx' }] }))).toBe(
      true,
    );
    expect(sameDraft(ALONE, startWith({ more: [] }))).toBe(true);
  });
});
