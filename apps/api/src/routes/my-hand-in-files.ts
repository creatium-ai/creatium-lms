import {
  HAND_IN_FILE_LIMITS as LIMITS,
  HAND_IN_FILE_TOO_LARGE,
  KeepHandInFileQuery,
  MyHandInFileParams,
  MyHandIns,
} from '@open-lms/contracts';
import {
  type Database,
  type HandInFileResult,
  keepHandInFile,
  type NewHandInFile,
  readMyHandInFile,
  removeHandInFile,
} from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { handInFileTypeOf } from '../hand-ins/type-of.js';
import { type RawBody } from '../http/raw-body.js';
import { readBytes } from '../http/read-bytes.js';
import { type Api } from '../http/route.js';
import { handInFile, sendingFile } from './hand-in-file.js';
import { toMyHandIns } from './hand-in-shapes.js';
import { ownAttempt } from '../learning/own-attempt.js';
import { REFUSED } from './learning-refusals.js';

const MIB = 1024 ** 2;
const TOO_LARGE = 'payload_too_large';
const PATH = '/me/attempts/:attemptId/hand-in-files/:fileId';

/** Its detail tells it from a person without room, which has the same code. */
export const fileTooLarge = (): ApiError => {
  const message = `Choose a file of ${LIMITS.fileBytes / MIB} MB or less`;
  return new ApiError(TOO_LARGE, message, [{ path: HAND_IN_FILE_TOO_LARGE, message }]);
};

const NOT_KEPT: Record<Exclude<HandInFileResult['status'], 'saved'>, () => ApiError> = {
  ...REFUSED,
  not_assignment: () => new ApiError('conflict', 'This lesson is not an assignment'),
  closed: () => new ApiError('conflict', 'This assignment takes no files now'),
  too_many: () => new ApiError('conflict', `You can hand in up to ${LIMITS.files} files`),
  full: () =>
    new ApiError(
      TOO_LARGE,
      `Your files for assignments can have ${LIMITS.allFileBytes / MIB} MB together`,
    ),
};

/** The file as the person's own, of an attempt that is theirs. */
export const ownFile = async (db: Database, principal: Principal, params: MyHandInFileParams) => ({
  ...(await ownAttempt(db, principal, params.attemptId)),
  id: params.fileId.toLowerCase(),
});

export const NOT_TAKEN = [
  'not_found',
  'conflict',
  TOO_LARGE,
  'unsupported_file',
  'company_storage_limit',
] as const;

const taking = {
  path: PATH,
  access: 'signed-in',
  params: MyHandInFileParams,
  response: MyHandIns,
} as const;

/** What the learner sees after a change, or why there was none. */
export function answered(result: HandInFileResult): MyHandIns {
  if (result.status !== 'saved') {
    throw NOT_KEPT[result.status]();
  }
  return toMyHandIns(result);
}

/** The bytes as they came, with the type that they have. */
export async function contentOf(
  raw: RawBody,
): Promise<Pick<NewHandInFile, 'bytes' | 'contentType'>> {
  const bytes = await readBytes(raw, LIMITS.fileBytes, fileTooLarge);
  const contentType = await handInFileTypeOf(bytes);
  if (!contentType) {
    throw new ApiError(
      'unsupported_file',
      'Choose a PDF, Word, PowerPoint, Excel, PNG or JPEG file',
    );
  }
  return { bytes, contentType };
}

/** The files of my own work for an assignment. An attempt of anyone else does not exist here. */
export function registerMyHandInFiles(api: Api, db: () => Database): void {
  /**
   * Keeps a file for the version I hand in next: name its `fileId` in the `files` of that one.
   * What it is, is read from its bytes. Sent again under the same id, it is kept once.
   */
  api.route({
    ...taking,
    method: 'put',
    query: KeepHandInFileQuery,
    rawBody: 'application/octet-stream',
    errors: NOT_TAKEN,
    handler: async ({ principal, params, query, raw }) => {
      const file = { ...(await ownFile(db(), principal, params)), ...(await contentOf(raw)) };
      const named = { ...file, name: query.fileName, limits: LIMITS };
      return answered(await keepHandInFile(db(), named));
    },
  });

  /** Takes away a file that I did not hand in. One that I did stays with its version. */
  api.route({
    ...taking,
    method: 'delete',
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params }) =>
      answered(await removeHandInFile(db(), await ownFile(db(), principal, params))),
  });

  api.route({
    ...sendingFile,
    errors: ['not_found', 'conflict'],
    path: PATH,
    access: 'signed-in',
    params: MyHandInFileParams,
    handler: async ({ principal, params }) => {
      const result = await readMyHandInFile(db(), await ownFile(db(), principal, params));
      if (result.status !== 'found') {
        throw result.status === 'not_found' ? handInFile(undefined) : NOT_KEPT[result.status]();
      }
      return result.file;
    },
  });
}
