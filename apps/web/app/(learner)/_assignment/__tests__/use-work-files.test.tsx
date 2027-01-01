import {
  HAND_IN_FILE_LIMITS as LIMITS,
  HAND_IN_FILE_TOO_LARGE,
  type HandInFile,
  type MyHandIns,
} from '@open-lms/contracts';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ATTEMPT_ID } from '../../../../test/learning';
import { copyHandInFile, dropHandInFile, keepHandInFile } from '../../_client/hand-in-files';
import { readHandIns } from '../../_client/hand-ins';
import { FILE_TROUBLE as T } from '../copy';
import { useWorkFiles } from '../use-work-files';

vi.mock('../../_client/hand-in-files', () => ({
  keepHandInFile: vi.fn(),
  dropHandInFile: vi.fn(),
  copyHandInFile: vi.fn(),
}));
vi.mock('../../_client/hand-ins', () => ({ readHandIns: vi.fn() }));

const KEPT: HandInFile = {
  id: '6e6e6e6e-0000-4000-8000-000000000001',
  name: 'Plan.pdf',
  type: 'application/pdf',
  size: 10,
};
const ANSWER: MyHandIns = { items: [], canHandIn: true, files: [KEPT] };
const ok = { ok: true, data: ANSWER } as const;
const refused = (code: string, status: number, paths?: string[]) =>
  ({ ok: false, failure: { code, status, requestId: null, paths } }) as const;

const file = (name = 'Plan.pdf', size = 10) => {
  const made = new File(['x'], name, { lastModified: 1 });
  Object.defineProperty(made, 'size', { value: size });
  return made;
};
function start(kept: readonly HandInFile[] = []) {
  const show = vi.fn((answer: { ok: boolean }) => answer.ok);
  const { result } = renderHook(() => useWorkFiles(ATTEMPT_ID, { kept, show }));
  const add = (...files: File[]) => act(() => result.current.add(files));
  return { result, show, add };
}

beforeEach(() => {
  vi.mocked(keepHandInFile).mockReset().mockResolvedValue(ok);
  vi.mocked(dropHandInFile).mockReset().mockResolvedValue(ok);
  vi.mocked(copyHandInFile).mockReset().mockResolvedValue(ok);
  vi.mocked(readHandIns).mockReset().mockResolvedValue(ok);
});
afterEach(cleanup);

describe('the files of the next version', () => {
  it('are kept one after the other, and shown as the server has them', async () => {
    const { result, show, add } = start();
    await add(file('One.pdf'), file('Two.pdf'));
    expect(vi.mocked(keepHandInFile).mock.calls.map(([, { file: sent }]) => sent.name)).toEqual([
      'One.pdf',
      'Two.pdf',
    ]);
    expect(show).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({ isBusy: false, problem: null });
    await act(() => result.current.remove(KEPT));
    expect(dropHandInFile).toHaveBeenCalledWith(ATTEMPT_ID, KEPT.id);
  });

  it('keep their id until the server has answered', async () => {
    vi.mocked(keepHandInFile).mockResolvedValueOnce(refused('offline', 0));
    const { add } = start();
    await add(file('One.pdf'));
    // Chosen again, and then once more on purpose.
    await add(file('One.pdf'));
    await add(file('One.pdf'));
    const [lost, again, another] = vi.mocked(keepHandInFile).mock.calls.map(([, { id }]) => id);
    expect(again).toBe(lost);
    expect(another).not.toBe(lost);
  });

  it.each([
    ['too large', [file('a.pdf', LIMITS.fileBytes + 1)], T.size],
    ['empty', [file('a.pdf', 0)], T.type],
    ['too many', Array.from({ length: LIMITS.files }, () => file()), T.too_many],
  ])('are not sent when they are %s', async (_what, files, problem) => {
    const { result, add } = start([KEPT]);
    await add(...files);
    expect(result.current.problem).toBe(problem);
    expect(keepHandInFile).not.toHaveBeenCalled();
  });

  it.each([
    ['unsupported_file', 415, T.type],
    ['payload_too_large', 413, T.full],
    ['company_storage_limit', 409, T.no_room],
    ['conflict', 409, T.closed],
    ['offline', 0, T.failed],
  ])('say why on %s, and stop there', async (code, status, problem) => {
    vi.mocked(keepHandInFile).mockResolvedValue(refused(code, status));
    const { result, add } = start();
    await add(file('One.pdf'), file('Two.pdf'));
    expect(result.current.problem).toBe(problem);
    expect(keepHandInFile).toHaveBeenCalledOnce();
  });
});

describe('a file that was picked in a drive', () => {
  const PICK = { ticket: 't', fileId: 'f' };
  const copyOf = async (kept: readonly HandInFile[] = []) => {
    const at = start(kept);
    await act(() => at.result.current.copy(PICK));
    return at;
  };

  it('is kept beside the others', async () => {
    const { result, show } = await copyOf();
    expect(copyHandInFile).toHaveBeenCalledWith(ATTEMPT_ID, { id: expect.any(String), ...PICK });
    expect(show).toHaveBeenCalledWith(ok);
    expect(result.current).toMatchObject({ isBusy: false, problem: null });
  });

  it('is there when only the answer was lost', async () => {
    vi.mocked(copyHandInFile).mockImplementation(async (_attempt, { id }) => {
      const files = [{ ...KEPT, id }];
      vi.mocked(readHandIns).mockResolvedValue({ ok: true, data: { ...ANSWER, files } });
      return refused('offline', 0);
    });
    expect((await copyOf()).result.current.problem).toBeNull();
  });

  it.each([
    [refused('offline', 0), T.failed],
    [refused('payload_too_large', 413, [HAND_IN_FILE_TOO_LARGE]), T.size],
    [refused('payload_too_large', 413), T.full],
    [refused('conflict', 409), T.closed],
    [refused('conflict', 409, ['file_not_there']), /cannot be read/],
    [refused('provider_unavailable', 502), /did not arrive/],
  ])('says why it was not taken', async (answer, problem) => {
    vi.mocked(copyHandInFile).mockResolvedValue(answer);
    expect((await copyOf()).result.current.problem).toMatch(problem);
  });

  it('is not asked for when there is no room', async () => {
    const { result } = await copyOf(Array.from({ length: LIMITS.files }, () => KEPT));
    expect(result.current.problem).toBe(T.too_many);
    expect(copyHandInFile).not.toHaveBeenCalled();
  });
});
