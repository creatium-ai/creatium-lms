import type { Editor } from '@tiptap/core';
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { COPY as BRAND_COPY } from '../../../brand/_screen/copy';
import { shrink } from '../../../brand/_screen/shrink';
import { whyNot } from '../../../brand/_screen/why-not';
import { usePictures } from '../usePictures';
import { WRITE_COPY as C } from '../write-copy';

vi.mock('../../../brand/_screen/shrink', () => ({ shrink: vi.fn() }));
vi.mock('../../../brand/_screen/why-not', () => ({ whyNot: vi.fn() }));

it.each([
  ['tooLarge', BRAND_COPY.tooLarge],
  ['unreadable', C.notPicture],
] as const)('says why a file that is %s does not go in the page', async (why, said) => {
  vi.mocked(shrink).mockResolvedValue(null);
  vi.mocked(whyNot).mockResolvedValue(why);
  const { result } = renderHook(() => usePictures());
  await act(() => result.current.add({} as Editor, [new File([''], 'office.png')]));
  expect(result.current.problem).toBe(said);
  expect(result.current.isAdding).toBe(false);
});
