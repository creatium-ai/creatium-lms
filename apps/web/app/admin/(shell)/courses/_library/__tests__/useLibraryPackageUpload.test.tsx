import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { pageLms } from '../../../../../_lms/page-lms';
import { lookAt } from '../../_package/look';
import { putFile, type PutEnd } from '../../_upload/put-file';
import { useLibraryPackageUpload } from '../useLibraryPackageUpload';

vi.mock('../../../../../_lms/page-lms', () => ({ pageLms: vi.fn() }));
vi.mock('../../_package/look', () => ({ lookAt: vi.fn() }));
vi.mock('../../_upload/put-file', () => ({ putFile: vi.fn() }));

const chooseFile = (name = 'training.zip') => new File(['zip data'], name);
const stored = (kind: string) => ({
  kind,
  id: crypto.randomUUID(),
  title: 'Safety training',
  createdAt: '2026-12-29T15:30:00.000Z',
  archivedAt: null,
});
const answer = (status: number, json: unknown): PutEnd => ({
  kind: 'answered',
  good: status < 300,
  status,
  json,
});
const request = (index = 0) => vi.mocked(putFile).mock.calls[index]?.[0];
const keyOf = (index = 0) =>
  new URL(request(index)?.url ?? '/', 'https://lms.example.test').searchParams.get('key');

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(pageLms).mockReturnValue('pine');
  vi.mocked(lookAt).mockResolvedValue({ ok: true, kind: 'scorm' });
});
afterEach(() => vi.unstubAllGlobals());

it('sends a valid upload key on plain HTTP without randomUUID', async () => {
  const item = stored('scorm');
  const getRandomValues = crypto.getRandomValues.bind(crypto);
  vi.stubGlobal('crypto', { getRandomValues });
  vi.mocked(putFile).mockResolvedValue(answer(200, item));
  const { result } = renderHook(useLibraryPackageUpload);
  await act(async () => result.current.choose(chooseFile()));
  expect(putFile).toHaveBeenCalledOnce();
  expect(keyOf()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(result.current.stage).toEqual({ kind: 'done', item });
});

it.each([
  [429, 'too_many_requests'],
  [500, 'storage_unavailable'],
] as const)(
  'retains the original uncertain key after a temporary %s refusal',
  async (status, code) => {
    vi.mocked(putFile)
      .mockResolvedValueOnce({ kind: 'lost' })
      .mockResolvedValueOnce(answer(status, { error: { code, requestId: null } }))
      .mockResolvedValueOnce(answer(200, stored('scorm')));
    const { result } = renderHook(useLibraryPackageUpload);
    await act(async () => result.current.choose(chooseFile()));
    expect(putFile).toHaveBeenCalledOnce();
    await act(async () => result.current.retry());
    expect(result.current.refused?.reasons).toEqual([expect.any(String)]);
    expect(result.current.stage.kind).toBe('uncertain');
    expect(putFile).toHaveBeenCalledTimes(2);
    await act(async () => result.current.retry());
    expect(result.current.stage.kind).toBe('done');
    expect(putFile).toHaveBeenCalledTimes(3);
    expect(keyOf(1)).toBe(keyOf());
    expect(keyOf(2)).toBe(keyOf());
  },
);

it.each([
  [401, 'unauthenticated'],
  [500, 'auth_unavailable'],
] as const)(
  'requires checking the library after a %s recovery authentication refusal',
  async (status, code) => {
    vi.mocked(putFile)
      .mockResolvedValueOnce({ kind: 'lost' })
      .mockResolvedValueOnce(answer(status, { error: { code, requestId: null } }))
      .mockResolvedValueOnce(answer(200, stored('scorm')));
    const { result } = renderHook(useLibraryPackageUpload);
    await act(async () => result.current.choose(chooseFile()));
    await act(async () => result.current.retry());
    expect(result.current.stage.kind).toBe('choosing');
    expect(result.current.refused?.reasons).toEqual([expect.stringContaining('Check the library')]);
    await act(async () => result.current.retry());
    expect(putFile).toHaveBeenCalledTimes(2);
  },
);

it.each([
  [403, 'forbidden', 'You can no longer add to this library.'],
  [404, 'not_found', 'This LMS does not accept packages in the library yet.'],
] as const)(
  'preserves the earlier uncertainty after a terminal %s response',
  async (status, code, firstRefusal) => {
    const refused = answer(status, { error: { code, requestId: null } });
    vi.mocked(putFile)
      .mockResolvedValueOnce(refused)
      .mockResolvedValueOnce({ kind: 'lost' })
      .mockResolvedValueOnce(refused);
    const { result } = renderHook(useLibraryPackageUpload);
    const file = chooseFile();
    await act(async () => result.current.choose(file));
    expect(result.current.refused?.reasons).toEqual([firstRefusal]);
    await act(async () => result.current.choose(file));
    expect(result.current.stage.kind).toBe('uncertain');
    await act(async () => result.current.retry());
    expect(keyOf(2)).toBe(keyOf(1));
    expect(result.current.stage.kind).toBe('choosing');
    expect(result.current.refused?.reasons).toEqual([
      'The earlier upload may have finished. Check the library or ask an admin before uploading again.',
    ]);
    await act(async () => result.current.retry());
    expect(putFile).toHaveBeenCalledTimes(3);
  },
);

it.each(['scorm', 'cmi5'] as const)('sends %s via POST and follows its progress', async (kind) => {
  vi.mocked(lookAt).mockResolvedValue({ ok: true, kind });
  const item = stored(kind);
  let complete: (value: PutEnd) => void = () => undefined;
  vi.mocked(putFile).mockImplementation(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const { result } = renderHook(useLibraryPackageUpload);
  const file = chooseFile();
  act(() => result.current.choose(file));
  await waitFor(() => expect(putFile).toHaveBeenCalledOnce());
  expect(request()).toEqual({
    method: 'POST',
    url: `/admin-api/library/package/${kind}?key=${keyOf()}`,
    type: 'application/zip',
    bytes: file,
  });
  expect(keyOf()).toMatch(/^[a-f0-9-]{36}$/);
  act(() => vi.mocked(putFile).mock.calls[0]?.[1](2));
  expect(result.current.stage).toMatchObject({
    kind: 'sending',
    sent: { sentBytes: 2, totalBytes: file.size },
  });
  act(() => vi.mocked(putFile).mock.calls[0]?.[1](file.size));
  expect(result.current.stage.kind).toBe('checking');
  await act(async () => complete(answer(200, item)));
  expect(result.current.stage).toEqual({ kind: 'done', item });
  act(() => result.current.retry());
  expect(putFile).toHaveBeenCalledOnce();
});

it.each([
  { kind: 'lost' },
  answer(500, { error: { code: 'unexpected', requestId: null } }),
  answer(200, { id: 'bad success' }),
] satisfies PutEnd[])(
  'retains the key for explicit retry after an uncertain result (%j)',
  async (uncertain) => {
    vi.mocked(putFile)
      .mockResolvedValueOnce(uncertain)
      .mockResolvedValue(answer(200, stored('scorm')));
    const { result } = renderHook(useLibraryPackageUpload);
    const file = chooseFile();
    await act(async () => result.current.choose(file));
    expect(result.current.stage.kind).toBe('uncertain');
    expect(putFile).toHaveBeenCalledOnce();
    await act(async () => {
      result.current.retry();
      result.current.retry();
    });
    expect(putFile).toHaveBeenCalledTimes(2);
    expect(request(1)?.bytes).toBe(file);
    expect(keyOf(1)).toBe(keyOf());
    await act(async () => result.current.choose(chooseFile('another.zip')));
    expect(putFile).toHaveBeenCalledTimes(3);
    expect(keyOf(2)).not.toBe(keyOf());
  },
);

it('keeps structured refusals and does not offer them as uncertain retries', async () => {
  vi.mocked(putFile).mockResolvedValue(
    answer(422, {
      error: {
        code: 'package_refused',
        requestId: null,
        paths: ['no_manifest'],
        message: 'Raw details',
      },
    }),
  );
  const { result } = renderHook(useLibraryPackageUpload);
  await act(async () => result.current.choose(chooseFile()));
  expect(result.current.stage.kind).toBe('choosing');
  expect(result.current.refused?.reasons).toEqual([expect.stringContaining('no imsmanifest.xml')]);
  expect(result.current.refused?.reasons.join(' ')).not.toContain('Raw details');
  act(() => result.current.retry());
  expect(putFile).toHaveBeenCalledOnce();
});

it('reports when the API explicitly says package storage is off', async () => {
  vi.mocked(putFile).mockResolvedValue(
    answer(500, {
      error: { code: 'content_unavailable', requestId: null },
    }),
  );
  const { result } = renderHook(useLibraryPackageUpload);
  await act(async () => result.current.choose(chooseFile()));
  expect(result.current.stage.kind).toBe('choosing');
  expect(result.current.refused?.reasons).toEqual([expect.stringContaining('not set up')]);
});

it('does not send a file that fails inspection or was inspected under a different company', async () => {
  vi.mocked(lookAt).mockResolvedValueOnce({ ok: false, problem: 'too_big' });
  const { result } = renderHook(useLibraryPackageUpload);
  await act(async () => result.current.choose(chooseFile()));
  expect(result.current.refused?.reasons).toEqual([expect.stringContaining('512 MB')]);
  vi.mocked(lookAt).mockImplementationOnce(async () => {
    vi.mocked(pageLms).mockReturnValue('oak');
    return { ok: true, kind: 'scorm' };
  });
  await act(async () => result.current.choose(chooseFile()));
  expect(putFile).not.toHaveBeenCalled();
  expect(result.current.stage.kind).toBe('choosing');
});

it('never resends an uncertain file under a different company', async () => {
  vi.mocked(putFile).mockResolvedValue({ kind: 'lost' });
  const { result } = renderHook(useLibraryPackageUpload);
  await act(async () => result.current.choose(chooseFile()));
  vi.mocked(pageLms).mockReturnValue('oak');
  await act(async () => result.current.retry());
  expect(putFile).toHaveBeenCalledOnce();
  expect(result.current.stage.kind).toBe('choosing');
});

it('hides a prior company result if the owner rerenders for a different company', async () => {
  vi.mocked(putFile).mockResolvedValue(answer(200, stored('scorm')));
  const { result, rerender } = renderHook(useLibraryPackageUpload);
  await act(async () => result.current.choose(chooseFile()));
  expect(result.current.stage.kind).toBe('done');
  vi.mocked(pageLms).mockReturnValue('oak');
  rerender();
  expect(result.current.stage.kind).toBe('choosing');
});

it('refuses to send an unbound choice and shows why', async () => {
  vi.mocked(pageLms).mockReturnValue(null);
  const { result } = renderHook(useLibraryPackageUpload);
  await act(async () => result.current.choose(chooseFile()));
  expect(result.current.refused).toMatchObject({
    fileName: 'training.zip',
    reasons: [expect.any(String)],
  });
  expect(lookAt).not.toHaveBeenCalled();
  expect(putFile).not.toHaveBeenCalled();
});

it('retains the key on rejected transport startup without leaving progress pending', async () => {
  vi.mocked(putFile)
    .mockRejectedValueOnce(new Error('XHR did not start'))
    .mockResolvedValueOnce(answer(200, stored('scorm')));
  const { result } = renderHook(useLibraryPackageUpload);
  await act(async () => result.current.choose(chooseFile()));
  expect(result.current.stage.kind).toBe('uncertain');
  expect(putFile).toHaveBeenCalledOnce();
  await act(async () => result.current.retry());
  expect(keyOf(1)).toBe(keyOf());
  expect(result.current.stage.kind).toBe('done');
});

it('does not paint the first file after a later selection wins', async () => {
  let complete: (value: PutEnd) => void = () => undefined;
  const current = stored('scorm');
  vi.mocked(putFile)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    )
    .mockResolvedValueOnce(answer(200, current));
  const { result } = renderHook(useLibraryPackageUpload);
  await act(async () => result.current.choose(chooseFile()));
  await act(async () => result.current.choose(chooseFile('new.zip')));
  expect(vi.mocked(putFile).mock.calls[0]?.[2].aborted).toBe(true);
  expect(keyOf(1)).not.toBe(keyOf());
  act(() => vi.mocked(putFile).mock.calls[0]?.[1](5));
  await act(async () => complete(answer(200, stored('scorm'))));
  expect(result.current.stage).toEqual({ kind: 'done', item: current });
});

it('aborts an in-flight upload when its owning UI unmounts', async () => {
  vi.mocked(putFile).mockImplementation(
    (_request, _progress, signal) =>
      new Promise((resolve) => {
        signal.addEventListener('abort', () => resolve({ kind: 'lost' }), { once: true });
      }),
  );
  const { result, unmount } = renderHook(useLibraryPackageUpload);
  await act(async () => result.current.choose(chooseFile()));
  const signal = vi.mocked(putFile).mock.calls[0]?.[2];
  expect(signal?.aborted).toBe(false);
  await act(async () => unmount());
  expect(signal?.aborted).toBe(true);
});

it('cancels the old run without showing its late result or losing the safe retry key', async () => {
  let complete: (value: PutEnd) => void = () => undefined;
  vi.mocked(putFile)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    )
    .mockResolvedValue(answer(200, stored('scorm')));
  const { result } = renderHook(useLibraryPackageUpload);
  await act(async () => result.current.choose(chooseFile()));
  const signal = vi.mocked(putFile).mock.calls[0]?.[2];
  act(() => result.current.cancel());
  expect(signal?.aborted).toBe(true);
  await act(async () => complete(answer(200, stored('scorm'))));
  expect(result.current.stage.kind).toBe('uncertain');
  await act(async () => result.current.retry());
  expect(keyOf(1)).toBe(keyOf());
});

it.each(['inspection', 'send'] as const)(
  'keeps a possibly committed upload after the file becomes unreadable during %s',
  async (where) => {
    const file = chooseFile();
    const send = vi.mocked(putFile);
    send.mockResolvedValueOnce({ kind: 'lost' });
    if (where === 'inspection') {
      vi.mocked(lookAt)
        .mockResolvedValueOnce({ ok: true, kind: 'scorm' })
        .mockResolvedValueOnce({ ok: false, problem: 'unreadable' });
    } else {
      send.mockResolvedValueOnce({ kind: 'file_unreadable' });
    }
    send.mockResolvedValue(answer(200, stored('scorm')));
    const { result } = renderHook(useLibraryPackageUpload);
    await act(async () => result.current.choose(file));
    expect(result.current.stage.kind).toBe('uncertain');
    const original = keyOf();
    await act(async () => result.current.retry());
    expect(result.current.stage.kind).toBe('uncertain');
    expect(result.current.refused?.reasons).toEqual([expect.any(String)]);
    const sends = where === 'inspection' ? 1 : 2;
    expect(send).toHaveBeenCalledTimes(sends);
    await act(async () => result.current.retry());
    expect(send).toHaveBeenCalledTimes(sends + 1);
    expect(send.mock.calls[sends]?.[0].bytes).toBe(file);
    expect(keyOf(sends)).toBe(original);
    expect(result.current.stage.kind).toBe('done');
  },
);

it('cancels retry inspection without forgetting the unresolved upload', async () => {
  let finishLooking: () => void = () => undefined;
  vi.mocked(lookAt)
    .mockResolvedValueOnce({ ok: true, kind: 'scorm' })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishLooking = () => resolve({ ok: true, kind: 'scorm' });
        }),
    );
  vi.mocked(putFile)
    .mockResolvedValueOnce({ kind: 'lost' })
    .mockResolvedValueOnce(answer(200, stored('scorm')));
  const { result } = renderHook(useLibraryPackageUpload);
  await act(async () => result.current.choose(chooseFile()));
  await act(async () => result.current.retry());
  expect(result.current.stage.kind).toBe('looking');
  act(() => result.current.cancel());
  await act(async () => finishLooking());
  expect(putFile).toHaveBeenCalledOnce();
  expect(result.current.stage.kind).toBe('uncertain');
  await act(async () => result.current.retry());
  expect(putFile).toHaveBeenCalledTimes(2);
  expect(keyOf(1)).toBe(keyOf());
  expect(result.current.stage.kind).toBe('done');
});
