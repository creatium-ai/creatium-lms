import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../test/learning';
import { learnerNote, NOTE_ID } from '../../../../test/notes';
import { changeNote, createNote, deleteNote, readNote, readNotes } from '../notes';

const send = vi.fn<typeof fetch>();
const WORDS = { text: 'Ask about the oven', atSeconds: 83 };
const ROOT = '/learner-api/me/notes';
const leaving = { keepalive: true };

beforeEach(() => {
  send.mockReset().mockImplementation(async () => Response.json(learnerNote()));
  vi.stubGlobal('fetch', send);
});
afterEach(() => vi.unstubAllGlobals());

it('reads, writes, changes and deletes on this site only', async () => {
  const kept = { ok: true, data: learnerNote() };
  expect(await readNote(NOTE_ID)).toEqual(kept);
  expect(await createNote({ ...WORDS, id: NOTE_ID, courseId: COURSE_ID }, leaving)).toEqual(kept);
  expect(await changeNote(NOTE_ID, { ...WORDS, version: 1 }, leaving)).toEqual(kept);
  send.mockResolvedValueOnce(new Response(null, { status: 204 }));
  expect(await deleteNote({ id: NOTE_ID, version: 2 })).toEqual({ ok: true, data: null });
  expect(send.mock.calls.map(([url, init]) => [init?.method, url])).toEqual([
    ['GET', `${ROOT}/${NOTE_ID}`],
    ['POST', ROOT],
    ['POST', `${ROOT}/${NOTE_ID}`],
    ['DELETE', `${ROOT}/${NOTE_ID}?version=2`],
  ]);
  expect(send.mock.calls[1]?.[1]?.keepalive).toBe(true);
});

it('asks for the notes of one lesson', async () => {
  send.mockResolvedValueOnce(Response.json({ items: [learnerNote()] }));
  const place = { courseId: COURSE_ID, itemId: NOTE_ID };
  expect(await readNotes(place)).toEqual({ ok: true, data: { items: [learnerNote()] } });
  expect(send.mock.calls[0]?.[0]).toBe(`${ROOT}?courseId=${COURSE_ID}&itemId=${NOTE_ID}`);
});
