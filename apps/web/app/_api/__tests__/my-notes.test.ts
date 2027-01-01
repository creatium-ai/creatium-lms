import { describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../test/learning';
import { learnerNote, NOTE_ID } from '../../../test/notes';
import type { ApiCallContext } from '../call';
import { changeMyNote, deleteMyNote, readMyNote, readMyNotes, writeMyNote } from '../my-notes';

function api(answer: () => Response = () => Response.json(learnerNote())) {
  const send = vi.fn<typeof fetch>(async () => answer());
  const context: ApiCallContext = { token: 'abc', baseUrl: 'http://api.test', fetch: send };
  return { send, context };
}
const ROOT = 'http://api.test/me/notes';
const WORDS = { text: 'Ask about the oven', atSeconds: 83 };

describe('the notes of a learner', () => {
  it('are read, written, changed and deleted at their own addresses', async () => {
    const { send, context } = api();
    await readMyNote(NOTE_ID, context);
    await writeMyNote({ ...WORDS, id: NOTE_ID, courseId: COURSE_ID }, context);
    await changeMyNote(NOTE_ID, { ...WORDS, version: 1 }, context);
    await deleteMyNote(NOTE_ID, { version: '2' }, context);
    expect(send.mock.calls.map(([url, init]) => [init?.method, url])).toEqual([
      ['GET', `${ROOT}/${NOTE_ID}`],
      ['POST', ROOT],
      ['PUT', `${ROOT}/${NOTE_ID}`],
      ['DELETE', `${ROOT}/${NOTE_ID}?version=2`],
    ]);
  });

  it('are listed for one lesson, or all', async () => {
    const { send, context } = api(() => Response.json({ items: [learnerNote()] }));
    expect(await readMyNotes({}, context)).toEqual({ ok: true, data: { items: [learnerNote()] } });
    await readMyNotes({ courseId: COURSE_ID }, context);
    expect(send.mock.calls.map(([url]) => url)).toEqual([ROOT, `${ROOT}?courseId=${COURSE_ID}`]);
  });

  it('never send what is no id, no note or no version', async () => {
    const { send, context } = api();
    const missing = { failure: { code: 'not_found' } };
    const unreadable = { failure: { code: 'validation_failed' } };
    expect(await readMyNote('../me', context)).toMatchObject(missing);
    expect(await changeMyNote('nope', { ...WORDS, version: 1 }, context)).toMatchObject(missing);
    expect(await deleteMyNote('nope', { version: 1 }, context)).toMatchObject(missing);
    expect(await writeMyNote({ ...WORDS, text: ' ' }, context)).toMatchObject(unreadable);
    expect(await changeMyNote(NOTE_ID, WORDS, context)).toMatchObject(unreadable);
    expect(await deleteMyNote(NOTE_ID, {}, context)).toMatchObject(unreadable);
    expect(await readMyNotes({ courseId: 'x' }, context)).toMatchObject(unreadable);
    expect(send).not.toHaveBeenCalled();
  });
});
