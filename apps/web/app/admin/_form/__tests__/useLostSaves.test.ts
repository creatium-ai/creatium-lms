import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { useLostSaves } from '../useLostSaves';

it('keeps each save that got no answer, until one did', () => {
  const { result } = renderHook(() => useLostSaves<string>());
  act(() => result.current.lose('one'));
  act(() => result.current.lose('two'));
  expect(result.current.lost).toEqual(['one', 'two']);
  act(() => result.current.forget());
  expect(result.current.lost).toEqual([]);
});
