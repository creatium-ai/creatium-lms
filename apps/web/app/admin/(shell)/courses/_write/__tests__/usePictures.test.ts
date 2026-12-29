import type { Editor } from '@tiptap/core';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { shrink } from '../../../brand/_screen/shrink';
import { usePictures } from '../usePictures';
import { WRITE_COPY as C } from '../write-copy';

vi.mock('../../../brand/_screen/shrink', () => ({ shrink: vi.fn(async () => null) }));
afterEach(cleanup);

it('keeps why a picture was not added, whatever is typed or pasted next', async () => {
  const { result } = renderHook(() => usePictures());
  await act(() => result.current.add({} as Editor, [new File(['x'], 'x.txt')]));
  expect(result.current.problem).toBe(C.notPicture);
  act(() => result.current.leaveOut(false));
  expect(result.current.problem).toBe(C.notPicture);
});

it('waits for both batches when a second paste finishes first', async () => {
  const { result } = renderHook(() => usePictures());
  const first = Promise.withResolvers<null>();
  vi.mocked(shrink).mockReturnValueOnce(first.promise);
  const add = () => result.current.add({} as Editor, [new File(['x'], 'x.txt')]);
  let waiting!: Promise<void>;
  act(() => {
    waiting = add();
  });
  await act(add);
  expect(result.current.isAdding).toBe(true);
  first.resolve(null);
  await act(() => waiting);
  expect(result.current.isAdding).toBe(false);
});

it('takes away only what it said about pictures in a paste', () => {
  const { result } = renderHook(() => usePictures());
  act(() => result.current.leaveOut(true));
  expect(result.current.problem).toBe(C.leftOut);
  act(() => result.current.leaveOut(false));
  expect(result.current.problem).toBeNull();
});
