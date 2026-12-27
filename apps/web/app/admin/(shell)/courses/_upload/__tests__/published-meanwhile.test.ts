// Node's File can be read; jsdom's cannot.
// @vitest-environment node
import type { VideoUpload } from '@open-lms/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { anUploadedVideo } from '../../../../../../test/courses';
import type { Answer, UploadApi } from '../api';
import { UploadDesk, type DeskTools } from '../desk';

const FILE = new File(['\0\0\0\x18ftypisom'], 'talk.mp4', { lastModified: 1000 });
const UPLOAD: VideoUpload = {
  uploadId: '5f0c2a52-8f0e-4d5e-9a57-2f1f8f0c0a11',
  courseId: '22222222-2222-4222-8222-222222222201',
  fileName: 'talk.mp4',
  byteSize: FILE.size,
  partSize: FILE.size,
  partCount: 1,
  receivedParts: [],
  state: 'uploading',
  expiresAt: '2026-12-29T10:00:00.000Z',
};
const PUBLISHED = { ok: false, code: 'published_meanwhile' } as const;
const DONE = { ok: true, data: anUploadedVideo() } as const;

/** A page that showed a draft, and an LMS where somebody else has published the course. */
function aDesk(answers: Awaited<ReturnType<UploadApi['complete']>>[]) {
  const seen: (boolean | undefined)[] = [];
  const have = { ...UPLOAD };
  const send = vi.fn(async (): Promise<Answer<null>> => {
    have.receivedParts = [1];
    return { ok: true, data: null };
  });
  const tools: DeskTools = {
    wasPublished: false,
    start: async () => ({ ok: true, data: UPLOAD }),
    cancel: async () => ({ ok: true, data: null }),
    read: async () => ({ ok: true, data: have }),
    complete: async (_id, wasPublished) => {
      seen.push(wasPublished);
      return answers.shift() ?? DONE;
    },
    send,
    alone: (_id, work) => work(),
    wait: async () => undefined,
    now: () => 0,
  };
  const desk = new UploadDesk(tools, []);
  desk.subscribe(() => undefined);
  return { desk, seen, send };
}

beforeEach(() => {
  vi.stubGlobal('window', {
    localStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
  });
});

describe('a video for a draft that somebody else published', () => {
  it('waits for a second press, and does not send the file again', async () => {
    const { desk, seen, send } = aDesk([PUBLISHED]);
    await desk.choose(FILE);
    expect(desk.state()).toMatchObject({ stage: { kind: 'asking' }, live: true, problem: null });
    expect(desk.state().open).toHaveLength(1);

    await desk.resume();
    expect(desk.state()).toMatchObject({ stage: { kind: 'done' }, open: [] });
    expect(seen).toEqual([false, true]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('is asked about too when the first answer was lost', async () => {
    const { desk, seen } = aDesk([{ ok: false, code: 'unreachable' }, PUBLISHED]);
    await desk.choose(FILE);
    expect(desk.state().stage.kind).toBe('asking');
    expect(seen).toEqual([false, false]);
  });

  it('is in the course when only the answer to the second press was lost', async () => {
    const { desk, seen } = aDesk([PUBLISHED, { ok: false, code: 'unreachable' }]);
    await desk.choose(FILE);
    await desk.resume();
    expect(desk.state().stage.kind).toBe('done');
    expect(seen).toEqual([false, true, true]);
  });

  it('can be canceled, and the page still knows that the course is published', async () => {
    const { desk } = aDesk([PUBLISHED]);
    await desk.choose(FILE);
    await desk.cancel(UPLOAD.uploadId);
    expect(desk.state()).toMatchObject({ stage: { kind: 'choosing' }, live: true, open: [] });
  });
});

it('says nothing of a course that the page knows nothing of', async () => {
  const { desk, seen } = aDesk([]);
  const quiet = new UploadDesk({ ...desk['tools'], wasPublished: undefined }, []);
  quiet.subscribe(() => undefined);
  await quiet.choose(FILE);
  expect(seen).toEqual([undefined]);
});
