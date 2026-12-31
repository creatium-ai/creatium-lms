import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { aLessonFile } from '../../../../../../test/lesson-files';
import { putFile } from '../../_upload/put-file';
import { useFileUpload } from '../useFileUpload';

vi.mock('../../_upload/put-file', () => ({ putFile: vi.fn() }));

const send = vi.mocked(putFile);
const file = new File(['PDF'], 'Safety & training.pdf');
const uuid = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

function keyOf(at: number): string | null {
  const url = send.mock.calls[at]?.[0].url;
  return url ? new URL(url, 'https://lms.test').searchParams.get('key') : null;
}

beforeEach(() => send.mockReset());

it('keeps one UUID after a lost response and starts a fresh attempt for an explicit selection', async () => {
  send.mockImplementationOnce(async (_request, sent) => {
    sent(file.size);
    return { kind: 'lost' };
  });
  send.mockResolvedValue({ kind: 'answered', good: true, status: 201, json: aLessonFile() });
  const { result } = renderHook(useFileUpload);
  await act(async () => result.current.choose(file));
  expect(result.current.refused?.code).toBe('lost_after');
  const key = keyOf(0);
  expect(key).toMatch(uuid);
  await act(async () => result.current.retry());
  expect(keyOf(1)).toBe(key);
  expect(send.mock.calls[1]?.[0].bytes).toBe(file);
  expect(result.current.stage.kind).toBe('ready');
  await act(async () => result.current.choose(file));
  expect(keyOf(2)).toMatch(uuid);
  expect(keyOf(2)).not.toBe(key);
});

it('aborts the current send when canceled and retains its key for a retry', async () => {
  send.mockImplementationOnce(
    (_request, _sent, signal) =>
      new Promise((resolve) => {
        signal.addEventListener('abort', () => resolve({ kind: 'lost' }), { once: true });
      }),
  );
  send.mockResolvedValueOnce({ kind: 'answered', good: true, status: 201, json: aLessonFile() });
  const { result } = renderHook(useFileUpload);
  await act(async () => result.current.choose(file));
  const pending = send.mock.calls[0]?.[2];
  expect(pending?.aborted).toBe(false);
  await act(async () => result.current.cancel());
  expect(pending?.aborted).toBe(true);
  expect(result.current.stage.kind).toBe('choosing');
  expect(result.current.refused).toBeNull();
  await act(async () => result.current.retry());
  expect(keyOf(1)).toMatch(uuid);
  expect(keyOf(1)).toBe(keyOf(0));
  expect(result.current.stage.kind).toBe('ready');
});
