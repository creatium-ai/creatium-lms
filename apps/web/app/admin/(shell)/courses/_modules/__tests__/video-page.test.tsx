import { cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShownContent } from '../../../../../_api/course-shape';
import { anItem, moduleId } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { PAGE_COPY as P } from '../../_form/video-page';
import { applyChange } from '../changes';
import { draftOf, type Draft } from '../draft';
import { EDITOR_COPY as C } from '../editor-copy';
import { ModulesEditor } from '../ModulesEditor';

vi.mock('../../_library/pick/actions', () => ({
  findItemsAction: vi.fn(() => Promise.resolve({ kind: 'found', items: [], next: null })),
}));
vi.mock('../../_cover/defaults', () => ({ DEFAULT_PICTURES: [] }));

const WATCH = 'https://www.youtube.com/watch?v=abcDEF123_-';
const FILE = 'https://files.example.org/talk.mp4?signature=ab12';
const packages = { note: null, ready: vi.fn(), take: vi.fn(), read: vi.fn(), refresh: vi.fn() };
const saved: ShownContent = {
  ...{ kind: 'video', url: WATCH, file: null, durationSeconds: 250, completionPercent: 90 },
};
let latest: Draft = [];

function Held({ start }: { start: Draft }) {
  const [draft, setDraft] = useState(start);
  latest = draft;
  const apply = (change: Parameters<typeof applyChange>[1]) =>
    setDraft((now) => applyChange(now, change));
  return <ModulesEditor draft={draft} apply={apply} packages={packages} busy={false} />;
}

const lesson = () => latest[0]?.items[0];
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const box = (name: RegExp) => screen.getByRole<HTMLInputElement>('textbox', { name });
const type = (name: RegExp, value: string) => fireEvent.change(box(name), { target: { value } });

async function changeSaved(started: boolean): Promise<void> {
  const items = [anItem(1, 'Talk', { content: saved, started })];
  renderInTheme(<Held start={draftOf({ modules: [{ id: moduleId(1), title: 'One', items }] })} />);
  await press(C.itemActions('Talk'));
  await userEvent.click(screen.getByRole('menuitem', { name: C.change }));
}

afterEach(cleanup);

describe('a lesson saved with a video page as its file', () => {
  it('says so, and still takes another title without a change to what it opens', async () => {
    await changeSaved(false);
    expect(screen.getByText(P.note)).toBeTruthy();
    type(/^Title/, 'Price talk');
    await press(C.save);
    expect(lesson()).toMatchObject({ title: 'Price talk', content: saved });
  });

  it('is made a link by its author', async () => {
    await changeSaved(false);
    await press(P.link);
    await press(C.save);
    expect(lesson()?.content).toMatchObject({ kind: 'link', url: WATCH, openIn: 'frame' });
  });

  it('offers no link once people have opened it, as its type is fixed then', async () => {
    await changeSaved(true);
    expect(screen.getByText(P.note)).toBeTruthy();
    expect(screen.queryByRole('button', { name: P.link })).toBeNull();
    type(/^Address/, 'https://youtu.be/abcDEF123_-');
    await press(C.save);
    expect(screen.getByText(P.fileNeeded)).toBeTruthy();
    type(/^Address/, FILE);
    await press(C.save);
    expect(lesson()?.content).toMatchObject({ kind: 'video', url: FILE });
  });
});
