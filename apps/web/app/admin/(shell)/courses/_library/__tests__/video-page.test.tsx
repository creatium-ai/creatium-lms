import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import { PAGE_COPY as P } from '../../_form/video-page';
import { LibraryScreen } from '../LibraryScreen';
import type { LibraryCard } from '../load';

const add = vi.hoisted(() => ({ addItemAction: vi.fn() }));
const change = vi.hoisted(() => ({ changeItemAction: vi.fn(), archiveItemAction: vi.fn() }));
vi.mock('../actions', () => add);
vi.mock('../change/actions', () => change);
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_cover/defaults', () => ({
  DEFAULT_PICTURES: [{ name: 'desk-forest', src: '/one.webp', shows: 'One' }],
}));

const WATCH = 'https://www.youtube.com/watch?v=abcDEF123_-';
const FILE = 'https://files.example.org/talk.mp4?signature=ab12';
const STATE = { q: null, type: null, after: null, all: false, archived: false };
const SAVED: LibraryCard = {
  ...{ id: '1', title: 'Talk', description: null, kind: 'video' },
  content: { kind: 'video', url: WATCH, file: null, durationSeconds: 250, completionPercent: 80 },
  ...{ thumbnailUrl: null, usedInCourses: 1, updatedAt: '2026-12-02T10:00:00.000Z' },
};

const show = () =>
  renderInTheme(
    <LibraryScreen
      view={{ kind: 'rows', state: STATE, rows: [SAVED], next: null, recovered: false, total: 1 }}
    />,
  );
const dialog = () => within(screen.getByRole('dialog', { name: /^(Add a|Edit) / }));
const box = (name: RegExp) => dialog().getByRole('textbox', { name });
const press = (name: string) => userEvent.click(dialog().getByRole('button', { name }));

async function startVideo(address: string): Promise<void> {
  show();
  await userEvent.click(screen.getByRole('button', { name: 'Add to library' }));
  await userEvent.click(screen.getByRole('button', { name: 'Video' }));
  await userEvent.click(box(/^Link/));
  await userEvent.paste(address);
  await userEvent.type(box(/^Title/), 'Talk');
}

async function edit(): Promise<void> {
  show();
  await userEvent.click(screen.getByRole('button', { name: 'Actions for Talk' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
}

beforeEach(() => {
  // jsdom has no layout, so nothing to scroll.
  Element.prototype.scrollIntoView = vi.fn();
  resetNavigation('/admin/courses/library');
  vi.clearAllMocks();
  add.addItemAction.mockResolvedValue({ kind: 'added', title: 'Talk' });
  change.changeItemAction.mockResolvedValue({ kind: 'changed', title: 'Talk' });
});
afterEach(cleanup);

describe('a video page added to the library as a video', () => {
  it('is not sent, and goes in as a link after one press', async () => {
    await startVideo(WATCH);
    await press('Add to library');
    expect(dialog().getByText(P.refused)).toBeTruthy();
    expect(add.addItemAction).not.toHaveBeenCalled();
    await press(P.link);
    expect(dialog().queryByText(P.refused)).toBeNull();
    expect(document.activeElement).toBe(box(/^Link/));
    await press('Add to library');
    expect(add.addItemAction).toHaveBeenCalledWith(
      expect.objectContaining({
        ...{ kind: 'link', url: WATCH, title: 'Talk', activity: 'video', openIn: 'frame' },
      }),
      [],
    );
  });

  it('is not what a file is, whatever comes after its name', async () => {
    await startVideo(FILE);
    expect(dialog().queryByText(P.note)).toBeNull();
    await press('Add to library');
    expect(add.addItemAction).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'video', url: FILE }),
      [],
    );
  });
});

describe('an item saved with a video page as its file', () => {
  it('says so, and still takes another title alone', async () => {
    await edit();
    expect(dialog().getByText(P.note)).toBeTruthy();
    await userEvent.type(box(/^Title/), ' 2');
    await press('Save');
    expect(change.changeItemAction).toHaveBeenCalledWith('1', {
      title: 'Talk 2',
      seenUpdatedAt: SAVED.updatedAt,
    });
  });

  it('is made a link by its author', async () => {
    await edit();
    await press(P.link);
    await press('Save');
    expect(change.changeItemAction).toHaveBeenCalledWith('1', {
      content: {
        ...{ kind: 'link', url: WATCH, completionRule: 'on_confirm' },
        ...{ activity: 'video', openIn: 'frame' },
      },
      seenUpdatedAt: SAVED.updatedAt,
    });
  });
});
