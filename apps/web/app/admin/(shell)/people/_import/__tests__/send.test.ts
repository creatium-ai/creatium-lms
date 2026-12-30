import { beforeEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { putFile } from '../../../courses/_upload/put-file';
import { sender, sendImport } from '../send';

vi.mock('../../../courses/_upload/put-file', () => ({ putFile: vi.fn() }));

const send = () =>
  sender('/admin-api/x', z.object({ n: z.number() }))(
    new Blob(['a']),
    new AbortController().signal,
  );
const answered = (good: boolean, json: unknown) =>
  vi.mocked(putFile).mockResolvedValue({ kind: 'answered', good, status: good ? 200 : 400, json });

beforeEach(() => vi.resetAllMocks());

it('hands on what is wrong with a file and on which line, for the page to say', async () => {
  const error = { code: 'validation_failed', requestId: null, paths: ['file.quotes'], line: 3 };
  answered(false, { error });
  expect(await send()).toMatchObject({
    ...{ ok: false, code: 'validation_failed', problems: ['file.quotes'], line: 3 },
  });
});

it('hands on which column of a file is meant', async () => {
  answered(false, { error: { code: 'validation_failed', paths: ['file.columns'], column: 5 } });
  expect(await send()).toMatchObject({ problems: ['file.columns'], column: 5 });
});

it.each([
  [{}, ''],
  [{ columnsKey: 'c' }, '?columns=c'],
  [{ changesKey: 'k', columnsKey: 'c' }, '?updateExisting=true&changes=k&columns=c'],
])('sends the keys the check gave: %j', async (keys, query) => {
  answered(true, {});
  await sendImport(new Blob(['a']), new AbortController().signal, keys);
  expect(vi.mocked(putFile).mock.calls[0]?.[0].url).toBe(`/admin-api/people/import${query}`);
});

it('does without a line when none is said', async () => {
  answered(false, { error: { code: 'conflict', requestId: null } });
  expect(await send()).toEqual({ ok: false, code: 'conflict', problems: [] });
});
