import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { suggestBrand, suggestPictures } from '../website';
import type { BrandDraft } from '../use-brand';
import { useWebsite } from '../use-website';

vi.mock('../website', () => ({ suggestBrand: vi.fn(), suggestPictures: vi.fn() }));
beforeEach(() => {
  vi.resetAllMocks();
});

const useSite = () => useWebsite({ unsaved: { pictures: {}, look: null } } as BrandDraft).site;
describe('website previews', () => {
  it('requests both parts only when asked and clears the result on edit', async () => {
    vi.mocked(suggestBrand).mockResolvedValue({ kind: 'ready', value: { brand: null } });
    vi.mocked(suggestPictures).mockResolvedValue({
      kind: 'ready',
      value: { logos: [], photos: [] },
    });
    const { result } = renderHook(useSite);
    act(() => result.current.edit('example.org'));
    expect(suggestBrand).not.toHaveBeenCalled();
    await act(() => result.current.find());
    expect(suggestBrand).toHaveBeenCalledWith({ address: 'example.org' }, expect.any(AbortSignal));
    expect(suggestPictures).toHaveBeenCalledWith(
      { address: 'example.org' },
      expect.any(AbortSignal),
    );
    expect(result.current.found).toEqual(
      expect.objectContaining({ errors: [], logos: [], photos: [], colors: [] }),
    );
    act(() => result.current.edit('sample.example'));
    expect(result.current.found).toBeUndefined();
    expect(result.current.loading).toBe(false);
  });
  it('cancels both requests on retry, page exit and unmount', () => {
    vi.mocked(suggestBrand).mockReturnValue(new Promise(() => {}));
    vi.mocked(suggestPictures).mockReturnValue(new Promise(() => {}));
    const { result, unmount } = renderHook(useSite);
    act(() => result.current.edit('sample.example'));
    const start = () =>
      act(() => {
        void result.current.find();
      });
    const stopped = (at: number) =>
      [suggestBrand, suggestPictures].map((fn) => vi.mocked(fn).mock.calls[at]?.[1]?.aborted);
    start();
    expect(stopped(0)).toEqual([false, false]);
    start();
    expect(stopped(0)).toEqual([true, true]);
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(stopped(1)).toEqual([true, true]);
    start();
    unmount();
    expect(stopped(2)).toEqual([true, true]);
  });
  it('ignores a response for a previous website', async () => {
    let finish = () => {};
    vi.mocked(suggestPictures).mockResolvedValue({ kind: 'failed' });
    vi.mocked(suggestBrand).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ kind: 'ready', value: { brand: null } });
        }),
    );
    const { result } = renderHook(useSite);
    act(() => result.current.edit('example.org'));
    let pending: Promise<void> | undefined;
    act(() => {
      pending = result.current.find();
    });
    expect(result.current.loading).toBe(true);
    act(() => result.current.edit('sample.example'));
    expect(vi.mocked(suggestBrand).mock.calls[0]?.[1]?.aborted).toBe(true);
    expect(vi.mocked(suggestPictures).mock.calls[0]?.[1]?.aborted).toBe(true);
    await act(async () => {
      finish();
      await pending;
    });
    expect(result.current.loading).toBe(false);
  });
  it('lets the author try again after a lost connection', async () => {
    vi.mocked(suggestBrand).mockResolvedValue({ kind: 'ready', value: { brand: null } });
    vi.mocked(suggestPictures)
      .mockRejectedValueOnce(new Error())
      .mockResolvedValueOnce({ kind: 'busy' });
    const { result } = renderHook(useSite);
    act(() => result.current.edit('example.org'));
    await act(() => result.current.find());
    expect(result.current.found?.errors[0]).toContain('could not read');
    await act(() => result.current.find());
    expect(result.current.found?.errors[0]).toContain('Please wait');
  });
});
