import {
  KeptPriorFile,
  PersonPriorLearningParams,
  PRIOR_LEARNING_FILE_TYPES as TYPES,
  PRIOR_LEARNING_LIMITS as LIMITS,
  PriorLearningFileType,
  PriorLearningParams,
} from '@open-lms/contracts';
import {
  type Database,
  keepPriorLearningFile,
  type PriorLearningFile,
  readPriorLearningFile,
  readPriorLearningFileOf,
} from '@open-lms/db';
import { type Response } from 'express';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { readBytes } from '../http/read-bytes.js';
import { overUnits, type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { priorFileTypeOf } from '../prior-learning/type-of.js';

const MIB = 1024 ** 2;
const MINE = '/me/prior-learning/:priorLearningId/file';
const ENDINGS: Record<PriorLearningFileType, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
};

export const noSuchCertificate = (): ApiError =>
  new ApiError('not_found', 'There is no such certificate');
export const alreadyReviewed = (): ApiError =>
  new ApiError('conflict', 'This certificate was reviewed, so it stays as it is');

const tooLarge = (): ApiError =>
  new ApiError('payload_too_large', `Choose a file of ${LIMITS.fileBytes / MIB} MB or less`);
const noRoom = (): ApiError =>
  new ApiError(
    'payload_too_large',
    `Your files can have ${LIMITS.allFileBytes / MIB} MB together. Remove one first`,
  );

const File = z.object({ contentType: PriorLearningFileType, bytes: z.instanceof(Buffer) });

/** Always to save and never to show, under a name that says nothing of its person. */
function sendFile(file: PriorLearningFile, _req: unknown, res: Response): Promise<void> {
  res.set({
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
  });
  res.attachment(`certificate.${ENDINGS[file.contentType]}`).type(file.contentType);
  res.send(file.bytes);
  return Promise.resolve();
}

function found(file: PriorLearningFile | undefined): PriorLearningFile {
  if (!file) {
    throw noSuchCertificate();
  }
  return file;
}

const sending = {
  method: 'get',
  response: File,
  sends: TYPES,
  statuses: [200],
  errors: ['not_found'],
  cacheControl: 'private, no-store',
  send: sendFile,
} as const;

function registerUpload(api: Api, db: () => Database): void {
  /** In place of the file it had, while nobody has reviewed it. The type is read from the bytes. */
  api.route({
    method: 'put',
    path: MINE,
    access: 'signed-in',
    params: PriorLearningParams,
    rawBody: 'application/octet-stream',
    response: KeptPriorFile,
    errors: [
      'not_found',
      'conflict',
      'payload_too_large',
      'unsupported_file',
      'company_storage_limit',
    ],
    handler: async ({ principal, requestId, params, raw }) => {
      const bytes = await readBytes(raw, LIMITS.fileBytes, tooLarge);
      const type = await priorFileTypeOf(bytes);
      if (!type) {
        throw new ApiError('unsupported_file', 'Choose a PDF, PNG or JPEG file');
      }
      const actor = actorOf(principal, requestId);
      const file = { contentType: type, bytes, most: LIMITS.allFileBytes };
      const result = await keepPriorLearningFile(db(), actor, params.priorLearningId, file);
      if (result !== 'saved') {
        const why = { not_found: noSuchCertificate, reviewed: alreadyReviewed, full: noRoom };
        throw why[result]();
      }
      return { type };
    },
  });
}

/** The files of certificates from elsewhere, for their own person and for who reviews them. */
export function registerPriorLearningFiles(api: Api, db: () => Database): void {
  registerUpload(api, db);
  api.route({
    ...sending,
    path: MINE,
    access: 'signed-in',
    params: PriorLearningParams,
    handler: async ({ principal: { organisationId, id: userId }, params }) =>
      found(
        await readPriorLearningFile(db(), { organisationId, userId, id: params.priorLearningId }),
      ),
  });
  api.route({
    ...sending,
    path: '/progress/people/:id/prior-learning/:priorLearningId/file',
    access: overUnits('progress.read'),
    params: PersonPriorLearningParams,
    handler: async ({ scope, params: { id: userId, priorLearningId: id } }) =>
      found(await readPriorLearningFileOf(db(), scope, { userId, id })),
  });
}
