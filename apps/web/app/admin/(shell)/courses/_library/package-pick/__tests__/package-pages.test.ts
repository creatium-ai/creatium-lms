import { expect, it, vi } from 'vitest';
import { packagePages } from '../package-pages';

it('requests server cursors for repeated pages and restarts a different search', async () => {
  const load = vi.fn().mockResolvedValue({
    items: [{ id: 'one', title: 'Safety', createdAt: '2026-12-02T10:00:00Z' }],
    next: 'page-two',
  });
  const page = packagePages('cmi5', load);
  const signal = new AbortController().signal;
  const request = { query: 'safety', page: 1, pageSize: 20, signal };
  expect(await page(request)).toMatchObject({
    options: [{ value: 'one', label: '#ONE · Safety · 2 Dec 2026, 10:00 UTC' }],
  });
  await page({ ...request, page: 2 });
  await page({ ...request, query: 'service' });
  expect(load.mock.calls).toEqual([
    [{ kind: 'cmi5', search: 'safety', cursor: null }, signal],
    [{ kind: 'cmi5', search: 'safety', cursor: 'page-two' }, signal],
    [{ kind: 'cmi5', search: 'service', cursor: null }, signal],
  ]);
});

it('does not use a cursor from an aborted answer', async () => {
  const control = new AbortController();
  const load = vi.fn(async () => {
    control.abort();
    return { items: [], next: 'discarded' };
  });
  const page = packagePages('scorm', load);
  const request = { query: '', page: 1, pageSize: 20, signal: control.signal };
  await expect(page(request)).rejects.toThrow();
  await expect(
    page({ ...request, page: 2, signal: new AbortController().signal }),
  ).rejects.toThrow();
  expect(load).toHaveBeenCalledOnce();
});
