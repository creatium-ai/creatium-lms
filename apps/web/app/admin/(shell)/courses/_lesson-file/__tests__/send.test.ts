// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aLessonFile } from '../../../../../../test/lesson-files';
import { putFile, type PutEnd } from '../../_upload/put-file';
import { sendFile } from '../send';

vi.mock('../../_upload/put-file', () => ({ putFile: vi.fn() }));

const FILE = new File(['x'], 'Price list & more.pdf');
const send = (end: PutEnd) => {
  vi.mocked(putFile).mockResolvedValue(end);
  return sendFile(FILE, vi.fn(), new AbortController().signal);
};
const answered = (status: number, json: unknown): PutEnd => ({
  kind: 'answered',
  good: status < 300,
  status,
  json,
});
const refusal = (code: string, more = {}) => ({ error: { code, requestId: null, ...more } });

beforeEach(() => vi.mocked(putFile).mockReset());

describe('one file on its way', () => {
  it('goes in one piece, under its own name', async () => {
    expect(await send(answered(201, aLessonFile()))).toEqual({ ok: true, file: aLessonFile() });
    expect(vi.mocked(putFile).mock.calls[0]?.[0]).toEqual({
      url: '/admin-api/lesson-files?fileName=Price+list+%26+more.pdf',
      method: 'POST',
      type: 'application/octet-stream',
      bytes: FILE,
    });
  });

  it.each<[string, PutEnd, object]>([
    ['the reason', answered(415, refusal('unsupported_file')), { code: 'unsupported_file' }],
    [
      'how much a company may keep',
      answered(409, refusal('company_storage_limit', { limit: 5 })),
      { code: 'company_storage_limit', limit: 5 },
    ],
    [
      'a name that cannot be used',
      answered(400, refusal('validation_failed', { paths: ['query.fileName'] })),
      { code: 'validation_failed' },
    ],
    [
      'a retry key that cannot be used',
      answered(400, refusal('validation_failed', { paths: ['query.key'] })),
      { code: 'validation_failed' },
    ],
    [
      'an upload that stopped arriving',
      answered(400, refusal('validation_failed')),
      { code: 'interrupted' },
    ],
    [
      'an earlier upload still in progress',
      answered(409, refusal('conflict', { paths: ['upload_in_progress'] })),
      { code: 'upload_in_progress' },
    ],
    [
      'a selection that needs a new upload',
      answered(409, refusal('conflict', { paths: ['upload_selection_changed'] })),
      { code: 'upload_selection_changed' },
    ],
    [
      'a first write that cannot be retried',
      answered(503, refusal('storage_unavailable', { paths: ['upload_selection_changed'] })),
      { code: 'upload_selection_changed' },
    ],
    [
      'an ambiguous storage failure',
      answered(503, refusal('storage_unavailable')),
      { code: 'storage_unavailable' },
    ],
    ['an unclassified conflict', answered(409, refusal('conflict')), { code: 'conflict' }],
    ['a proxy that stopped it', answered(413, null), { code: 'over_limit' }],
    ['an answer it cannot read', answered(201, { fileId: 1 }), { code: 'unexpected' }],
    ['no answer', { kind: 'lost' }, { code: 'unreachable' }],
    ['a file that is gone', { kind: 'file_unreadable' }, { code: 'file_unreadable' }],
  ])('ends with %s', async (_, end, expected) => {
    expect(await send(end)).toMatchObject({ ok: false, ...expected });
  });
});
