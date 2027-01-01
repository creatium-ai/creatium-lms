import {
  CLOUD_FILE_PROBLEMS,
  CloudFileList,
  CloudFilesOpened,
  CloudFileSources,
  ConnectorSignIn,
  LessonFile,
  type CloudFileProblem,
  type ListCloudFilesBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { UploadRefusal } from '../../../../_api/upload-refusal';
import type { FileRefusal } from '../_lesson-file/refusals';

/** A place the company has set up. */
export type CloudSource = CloudFileSources['items'][number];

/** One file an author picked there, with what opens it for a few minutes. */
export interface CloudPick {
  from: string;
  ticket: string;
  fileId: string;
  /** Null where only its copy tells. */
  fileName: string | null;
}

type CloudResult<T> = { ok: true; data: T } | ({ ok: false } & FileRefusal);

const isProblem = (path: string): path is CloudFileProblem =>
  CLOUD_FILE_PROBLEMS.some((one) => one === path);

/** One call to a route of this site. */
async function callCloud<T>(
  path: string,
  shape: z.ZodType<T>,
  init: RequestInit = {},
): Promise<CloudResult<T>> {
  let response: Response;
  try {
    response = await fetch(path, { cache: 'no-store', ...init });
  } catch {
    return { ok: false, code: 'unreachable' };
  }
  const json: unknown = await response.json().catch(() => null);
  if (response.ok) {
    const answer = shape.safeParse(json);
    return answer.success ? { ok: true, data: answer.data } : { ok: false, code: 'unexpected' };
  }
  const refusal = UploadRefusal.safeParse(json);
  if (!refusal.success) {
    return { ok: false, code: 'unexpected' };
  }
  const { code, paths = [], limit } = refusal.data.error;
  return { ok: false, code: paths.find(isProblem) ?? code, limit };
}

const send = (body: object, signal?: AbortSignal): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
  signal,
});

/** Picking a file, at the routes of one use of it. `words` are about the files of that use. */
export const cloudApi = (path: string, words: { empty: string; tooLarge: string }) => ({
  words,
  readSources: () => callCloud(path, CloudFileSources),
  startSignIn: (provider: CloudSource['provider']) =>
    callCloud(`${path}/${provider}/sign-in`, ConnectorSignIn, { method: 'POST' }),
  openFiles: (answer: { state: string; code: string }) =>
    callCloud(`${path}/open`, CloudFilesOpened, send(answer)),
  listFiles: (asked: ListCloudFilesBody) => callCloud(`${path}/list`, CloudFileList, send(asked)),
  /** Sent even while the page goes away. */
  closeFiles: (ticket: string) =>
    callCloud(`${path}/close`, z.null(), { ...send({ ticket }), keepalive: true }),
});
export type CloudApi = ReturnType<typeof cloudApi>;

const PATH = '/admin-api/cloud-files';
export const LESSON_CLOUD = cloudApi(PATH, {
  empty: 'No PDF, Word or PowerPoint file here.',
  tooLarge: 'Too large for this LMS',
});

export const copyFile = ({ ticket, fileId }: CloudPick, signal: AbortSignal) =>
  callCloud(`${PATH}/copy`, LessonFile, send({ ticket, fileId }, signal));
