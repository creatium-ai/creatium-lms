// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { aLessonFile } from '../../../../../../test/lesson-files';
import { MAX_LESSON_FILE_BYTES } from '../../../../../_api/lesson-file';
import { runFile, type FileState } from '../run';
import type { FileEnd, SendFile } from '../send';

const PDF = new File(['%PDF-1.7 a page'], 'Price list.pdf');
const DONE: FileEnd = { ok: true, file: aLessonFile() };

/** Runs one upload whose sending goes half way, all the way, then ends as told. */
async function run(end: FileEnd, file = PDF, signal = new AbortController().signal) {
  const heard: FileState[] = [];
  const send = vi.fn<SendFile>(async ({ size }, onSent) => {
    onSent(size / 2);
    onSent(size);
    return end;
  });
  const onChange = (state: FileState) => heard.push(state);
  await runFile({ file, send, now: () => 0, signal, onChange });
  return { heard, send, last: heard.at(-1) };
}

describe('sending the file of a lesson', () => {
  it('shows how much has gone, waits for the check, and is ready', async () => {
    const { heard, last } = await run(DONE);
    expect(heard.map(({ stage }) => stage.kind)).toEqual([
      'sending',
      'sending',
      'checking',
      'ready',
    ]);
    expect(heard[0]?.stage).toMatchObject({ fileName: PDF.name, sent: { totalBytes: PDF.size } });
    expect(last).toEqual({ stage: { kind: 'ready', file: aLessonFile() }, refused: null });
  });

  it('goes back to choosing with the reason of a refusal', async () => {
    const { last } = await run({ ok: false, code: 'company_storage_limit', limit: 5 });
    expect(last).toEqual({
      stage: { kind: 'choosing' },
      refused: { fileName: PDF.name, code: 'company_storage_limit', limit: 5 },
    });
  });

  it.each(['unreachable', 'unexpected'])(
    'says the file may be kept when all of it went and the answer was %s',
    async (code) => {
      const { last } = await run({ ok: false, code });
      expect(last?.refused).toEqual({ fileName: PDF.name, code: 'lost_after' });
    },
  );

  it('says the connection was lost when only a part of it went', async () => {
    const onChange = vi.fn<(state: FileState) => void>();
    const send: SendFile = async ({ size }, onSent) => {
      onSent(size / 2);
      return { ok: false, code: 'unreachable' };
    };
    const { signal } = new AbortController();
    await runFile({ file: PDF, send, now: () => 0, signal, onChange });
    expect(onChange.mock.lastCall?.[0].refused?.code).toBe('unreachable');
  });

  it.each([
    ['empty', 0],
    ['payload_too_large', MAX_LESSON_FILE_BYTES + 1],
  ])('sends nothing of a file that is %s', async (code, size) => {
    const file = Object.defineProperty(new File([], 'a.pdf'), 'size', { value: size });
    const { send, last } = await run(DONE, file);
    expect(send).not.toHaveBeenCalled();
    expect(last?.refused).toEqual({ fileName: 'a.pdf', code });
  });

  it('says nothing more once it was stopped', async () => {
    const { heard } = await run(DONE, PDF, AbortSignal.abort());
    expect(heard).toEqual([]);
  });
});
