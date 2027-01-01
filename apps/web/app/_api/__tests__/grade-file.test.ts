// @vitest-environment node
import { GRADE_FILE_LIMITS } from '@open-lms/contracts';
import { describe, expect, it, vi } from 'vitest';
import { forwardGradeCheck, forwardGrades } from '../grade-file';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

const API = 'http://api.test';
const COURSE = { courseId: '5f0c2a52-8f0e-4d5e-9a57-2f1f8f0c0a11' };
const PATH = `${API}/progress/courses/${COURSE.courseId}/gradebook/spreadsheet`;
const FILE = 'email,lesson,score,reason\nana@example.com,Quiz,85,On paper\n';
const SEEN = 'a'.repeat(128);
const COUNTS = { new: 0, existing: 0, refused: 0 };
const CHECK = { encoding: 'utf-8', ignoredColumns: [], counts: COUNTS, rows: [] };
const SAVED = { corrected: 1, existing: 0, leftOut: 0 };

const answering = (body: unknown) => vi.fn(async () => Response.json(body));
const session = (send: typeof fetch) => ({ token: 'token-abc', baseUrl: API, fetch: send });
const upload = (query = '', length = FILE.length) =>
  new Request(`http://lms.test/x${query}`, {
    method: 'PUT',
    body: FILE,
    headers: { 'content-length': String(length) },
  });
const sent = (send: ReturnType<typeof answering>) => {
  const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
  return { url, body: new TextDecoder().decode(init.body as ArrayBuffer) };
};

describe('passing a file of scores on to the API', () => {
  it('sends the file to be checked as it is', async () => {
    const send = answering(CHECK);
    const answer = await forwardGradeCheck(COURSE, upload(), session(send));
    expect(answer).toEqual({ ok: true, data: CHECK });
    expect(sent(send)).toEqual({ url: `${PATH}/check`, body: FILE });
  });

  it('sends it to be saved with the key of the check, and nothing else', async () => {
    const send = answering(SAVED);
    const answer = await forwardGrades(COURSE, upload(`?seen=${SEEN}&more=1`), session(send));
    expect(answer).toEqual({ ok: true, data: SAVED });
    expect(sent(send).url).toBe(`${PATH}?seen=${SEEN}`);
  });

  it('asks nothing of the API without that key, for no course, or for too large a file', async () => {
    const send = answering(SAVED);
    const nowhere = { courseId: '../people' };
    const large = upload('', GRADE_FILE_LIMITS.bytes + 1);
    const answers = [
      await forwardGrades(COURSE, upload('?seen=mine'), session(send)),
      await forwardGrades(nowhere, upload(`?seen=${SEEN}`), session(send)),
      await forwardGradeCheck(nowhere, upload(), session(send)),
      await forwardGradeCheck(COURSE, large, session(send)),
    ];
    expect(answers.map((one) => one.ok || one.failure.status)).toEqual([400, 400, 400, 413]);
    expect(send).not.toHaveBeenCalled();
  });
});
