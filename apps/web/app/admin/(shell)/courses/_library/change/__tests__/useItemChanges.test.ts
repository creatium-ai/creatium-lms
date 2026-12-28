import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { LibraryCard, LibraryView } from '../../load';
import { useItemChanges } from '../useItemChanges';

const { archiveItemAction } = vi.hoisted(() => ({ archiveItemAction: vi.fn() }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../actions', () => ({ archiveItemAction }));

const card = (id: string): LibraryCard => ({
  id,
  title: `Item ${id}`,
  description: null,
  kind: 'file',
  thumbnailUrl: null,
  usedInCourses: 0,
  updatedAt: '2026-12-02T10:00:00.000Z',
});
const VIEW: LibraryView = {
  kind: 'rows',
  state: { q: null, type: null, after: null, all: false, archived: false },
  rows: [],
  next: null,
  recovered: false,
  total: 0,
};
const start = () => renderHook(() => useItemChanges(VIEW, vi.fn())).result;

it('a late answer closes its own dialog, and not the one that was opened after it', () => {
  const changes = start();
  act(() => changes.current.ask('replace', card('1')));
  const { saved } = changes.current;
  act(() => changes.current.close());
  act(() => changes.current.ask('edit', card('2')));
  act(() => saved('Item 1'));
  expect(changes.current.asked).toMatchObject({ kind: 'edit', item: { id: '2' } });

  act(() => changes.current.saved('Item 2'));
  expect(changes.current.asked).toBeNull();
});

it('an item that is restored leaves open what was opened meanwhile', async () => {
  let answer: (end: unknown) => void = () => undefined;
  archiveItemAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const changes = start();
  act(() => changes.current.ask('restore', card('1')));
  act(() => changes.current.ask('edit', card('2')));
  await act(async () => answer({ kind: 'done' }));
  expect(changes.current.asked).toMatchObject({ kind: 'edit', item: { id: '2' } });
});
