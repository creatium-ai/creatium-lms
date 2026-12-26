import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { suggestBrand, suggestPictures } from '../website';
import { useWebsite } from '../use-website';

vi.mock('../website', () => ({ suggestBrand: vi.fn(), suggestPictures: vi.fn() }));
beforeEach(() => {
  vi.resetAllMocks();
});

describe('website previews', () => {
  it('requests pictures only when asked and clears both previews on edit', async () => {
    vi.mocked(suggestBrand).mockResolvedValue({ kind: 'ready', value: { brand: null } });
    vi.mocked(suggestPictures).mockResolvedValue({
      kind: 'ready',
      value: { logos: [], photos: [] },
    });
    const { result } = renderHook(useWebsite);
    act(() => result.current.edit('example.org'));
    expect(suggestBrand).not.toHaveBeenCalled();
    await act(() => result.current.findLook());
    expect(suggestBrand).toHaveBeenCalledWith({ address: 'example.org' });
    expect(suggestPictures).not.toHaveBeenCalled();
    await act(() => result.current.findPictures());
    expect(result.current.pictures.kind).toBe('ready');
    expect(result.current.look.kind).toBe('ready');
    act(() => result.current.edit('sample.example'));
    expect(result.current.pictures.kind).toBe('idle');
    expect(result.current.look.kind).toBe('idle');
  });
  it('ignores a response for a previous website', async () => {
    let finish = () => {};
    vi.mocked(suggestBrand).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ kind: 'ready', value: { brand: null } });
        }),
    );
    const { result } = renderHook(useWebsite);
    act(() => result.current.edit('example.org'));
    let pending: Promise<void> | undefined;
    act(() => {
      pending = result.current.findLook();
    });
    expect(result.current.look.kind).toBe('loading');
    act(() => result.current.edit('sample.example'));
    await act(async () => {
      finish();
      await pending;
    });
    expect(result.current.look.kind).toBe('idle');
  });
  it('lets the author try again after a lost connection', async () => {
    vi.mocked(suggestPictures)
      .mockRejectedValueOnce(new Error())
      .mockResolvedValueOnce({ kind: 'busy' });
    const { result } = renderHook(useWebsite);
    act(() => result.current.edit('example.org'));
    await act(() => result.current.findPictures());
    expect(result.current.pictures.kind).toBe('failed');
    await act(() => result.current.findPictures());
    expect(result.current.pictures.kind).toBe('busy');
  });
});
