import { beforeEach, expect, it, vi } from 'vitest';
import { pageLms } from '../../../../../../_lms/page-lms';
import { findPackages, type FindPackagesResult } from '../find-packages';
import { loadPackagesFor } from '../load-packages';

vi.mock('../../../../../../_lms/page-lms', () => ({ pageLms: vi.fn() }));
vi.mock('../find-packages', () => ({ findPackages: vi.fn() }));

const company = 'pine';
const page = { kind: 'scorm', search: 'safety', cursor: 'next' } as const;
const found = {
  kind: 'found',
  items: [{ id: 'one', title: 'Safety', createdAt: '2026-12-02T10:00:00Z' }],
  next: null,
} as const;

beforeEach(() => {
  vi.mocked(pageLms).mockReset().mockReturnValue(company);
  vi.mocked(findPackages).mockReset();
});

it('uses the bound company without forwarding the AbortSignal to the server', async () => {
  vi.mocked(findPackages).mockResolvedValue({ ...found, items: [...found.items] });
  const load = loadPackagesFor(company);
  expect(await load(page, new AbortController().signal)).toEqual({
    items: found.items,
    next: null,
  });
  expect(findPackages).toHaveBeenCalledExactlyOnceWith({ ...page, companyId: company });
});

it('does not call the server when aborted or the page switched companies', async () => {
  const cancel = new AbortController();
  cancel.abort();
  const load = loadPackagesFor(company);
  await expect(load(page, cancel.signal)).rejects.toMatchObject({ name: 'AbortError' });
  vi.mocked(pageLms).mockReturnValue('oak');
  await expect(load(page, new AbortController().signal)).rejects.toThrow();
  expect(findPackages).not.toHaveBeenCalled();
});

it.each(['abort', 'company switch'] as const)(
  'drops an in-flight page after %s',
  async (change) => {
    let finish: (answer: FindPackagesResult) => void = () => undefined;
    vi.mocked(findPackages).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const cancel = new AbortController();
    const loading = loadPackagesFor(company)(page, cancel.signal);
    if (change === 'abort') {
      cancel.abort();
    } else {
      vi.mocked(pageLms).mockReturnValue('oak');
    }
    finish({ ...found, items: [...found.items] });
    await expect(loading).rejects.toThrow();
    expect(findPackages).toHaveBeenCalledOnce();
  },
);

it('reports a refused read as an error rather than an empty page', async () => {
  vi.mocked(findPackages).mockResolvedValue({ kind: 'account', state: 'company_changed' });
  await expect(loadPackagesFor(company)(page, new AbortController().signal)).rejects.toThrow();
});
