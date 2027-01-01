import { HAND_IN_FILE_TYPES, HandInFileType } from '@open-lms/contracts';
import { type HandInFileBytes } from '@open-lms/db';
import { type Request, type Response } from 'express';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { lessonFileHeaders } from '../lesson-files/headers.js';

const File = z.object({
  name: z.string(),
  contentType: HandInFileType,
  bytes: z.instanceof(Buffer),
});

/** Pictures and PDFs can be looked at, where nothing in them runs. The others are only saved. */
function sendFile(file: HandInFileBytes, _req: Request, res: Response): Promise<void> {
  const { name: fileName, contentType } = file;
  res.set(lessonFileHeaders({ fileName, contentType }, false)).type(contentType);
  res.send(file.bytes);
  return Promise.resolve();
}

/** What both ways to a file of a hand-in have in common. */
export const sendingFile = {
  method: 'get',
  response: File,
  sends: HAND_IN_FILE_TYPES,
  statuses: [200],
  errors: ['not_found'],
  cacheControl: 'private, no-store',
  send: sendFile,
} as const;

/** One answer for every reason, so it tells nobody which files there are. */
export function handInFile(file: HandInFileBytes | undefined): HandInFileBytes {
  if (!file) {
    throw new ApiError('not_found', 'There is no such file');
  }
  return file;
}
