// @vitest-environment node
import { COMPANY_HEADERS } from '@open-lms/contracts';
import { beforeEach, expect, it, vi } from 'vitest';
import { aLibraryItem, LIBRARY_ITEM_ID } from '../../../../../../../test/library';
import { fetchLibrary } from '../../../../../../_api/library';
import { companyHeaders } from '../../../../../../_lms/open-lms';
import { findPackages } from '../find-packages';

vi.mock('../../../../../../_api/library', () => ({ fetchLibrary: vi.fn() }));
vi.mock('../../../../../../_lms/open-lms', () => ({ companyHeaders: vi.fn() }));

const companyId = 'd160cce3-8f97-47e3-8ccb-d129c0ce2c75';
const other = 'c0947080-2110-478c-840f-68b5328764c4';
const input = { companyId, kind: 'scorm', search: '', cursor: null };

beforeEach(() => {
  vi.mocked(fetchLibrary).mockReset();
  vi.mocked(companyHeaders)
    .mockReset()
    .mockResolvedValue({
      [COMPANY_HEADERS.page]: companyId,
      [COMPANY_HEADERS.open]: companyId,
    });
});

it.each(['scorm', 'cmi5'] as const)(
  'uses the active %s filter, validated search and opaque cursor',
  async (kind) => {
    vi.mocked(fetchLibrary).mockResolvedValue({
      ok: true,
      data: {
        items: [
          aLibraryItem({ content: { kind } }),
          aLibraryItem({ content: { kind }, archivedAt: '2026-01-01T00:00:00.000Z' }),
          aLibraryItem({ content: { kind: kind === 'scorm' ? 'cmi5' : 'scorm' } }),
          aLibraryItem({ content: { kind: 'other' } }),
        ],
        total: 30,
        nextCursor: 'next/page+1',
      },
    });
    expect(
      await findPackages({
        ...input,
        kind,
        search: '  care & safety  ',
        cursor: 'prior/page+1',
        archived: 'true',
        forCourse: 'true',
      }),
    ).toEqual({
      kind: 'found',
      items: [
        { id: LIBRARY_ITEM_ID, title: 'Our pricing page', createdAt: aLibraryItem().createdAt },
      ],
      next: 'next/page+1',
    });
    const [query] = vi.mocked(fetchLibrary).mock.calls[0] ?? [];
    expect(Object.fromEntries(new URLSearchParams(query))).toEqual({
      kind,
      search: 'care & safety',
      cursor: 'prior/page+1',
      limit: '20',
    });
  },
);

it('omits empty filters, keeps empty success distinct from an unreadable response', async () => {
  vi.mocked(fetchLibrary)
    .mockResolvedValueOnce({ ok: true, data: { items: [], total: 0, nextCursor: null } })
    .mockResolvedValueOnce({ ok: false, kind: 'unreadable', requestId: 'support' });
  expect(await findPackages({ ...input, search: '   ' })).toEqual({
    kind: 'found',
    items: [],
    next: null,
  });
  const [query] = vi.mocked(fetchLibrary).mock.calls[0] ?? [];
  expect(Object.fromEntries(new URLSearchParams(query))).toEqual({ kind: 'scorm', limit: '20' });
  expect(await findPackages(input)).toEqual({ kind: 'unreachable', requestId: 'support' });
});

it.each([
  { kind: 'video' },
  { search: 'x'.repeat(101) },
  { search: 'care\ntraining' },
  { cursor: 4 },
  { companyId: 'not a company' },
])('refuses malformed input before reading the library: %j', async (override) => {
  expect(await findPackages({ ...input, ...override })).toEqual({
    kind: 'failed',
    requestId: null,
  });
  expect(fetchLibrary).not.toHaveBeenCalled();
});

it.each<Record<string, string>>([
  {},
  { [COMPANY_HEADERS.page]: other, [COMPANY_HEADERS.open]: other },
  { [COMPANY_HEADERS.page]: companyId, [COMPANY_HEADERS.open]: other },
])('refuses unbound or changed company context before a list call: %j', async (headers) => {
  vi.mocked(companyHeaders).mockResolvedValue(headers);
  expect(await findPackages(input)).toEqual({ kind: 'account', state: 'company_changed' });
  expect(fetchLibrary).not.toHaveBeenCalled();
});

it('preserves the account refusal when the API reports a company switch', async () => {
  vi.mocked(fetchLibrary).mockResolvedValue({
    ok: false,
    kind: 'account',
    state: 'company_changed',
  });
  expect(await findPackages(input)).toEqual({ kind: 'account', state: 'company_changed' });
});
