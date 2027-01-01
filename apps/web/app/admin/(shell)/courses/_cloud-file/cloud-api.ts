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
import type { z } from 'zod';
import { UploadRefusal } from '../../../../_api/upload-refusal';
import type { FileRefusal } from '../_lesson-file/refusals';

const PATH = '/admin-api/cloud-files';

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

export type CloudResult<T> = { ok: true; data: T } | ({ ok: false } & FileRefusal);

const isProblem = (path: string): path is CloudFileProblem =>
  CLOUD_FILE_PROBLEMS.some((one) => one === path);

async function call<T>(
  path: string,
  shape: z.ZodType<T>,
  init: RequestInit = {},
): Promise<CloudResult<T>> {
  let response: Response;
  try {
    response = await fetch(`${PATH}${path}`, { cache: 'no-store', ...init });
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

export const readSources = () => call('', CloudFileSources);

export const startSignIn = (provider: CloudSource['provider']) =>
  call(`/${provider}/sign-in`, ConnectorSignIn, { method: 'POST' });

export const openFiles = (answer: { state: string; code: string }) =>
  call('/open', CloudFilesOpened, send(answer));

export const listFiles = (asked: ListCloudFilesBody) => call('/list', CloudFileList, send(asked));

export const copyFile = ({ ticket, fileId }: CloudPick, signal: AbortSignal) =>
  call('/copy', LessonFile, send({ ticket, fileId }, signal));
