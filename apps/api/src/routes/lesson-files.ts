import { type Request, type Response } from 'express';
import { z } from 'zod';
import {
  ItemParams,
  LessonFile,
  LessonFileType,
  permissionsOf,
  UploadLessonFileQuery,
  type ErrorCode,
} from '@open-lms/contracts';
import {
  findPerson,
  lessonFileFor,
  lessonFilesById,
  requireOpenCompany,
  type Database,
  type LessonFileRequest,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { lessonFileHeaders } from '../lesson-files/headers.js';
import { lessonFileMaxBytes } from '../lesson-files/settings.js';
import { uploadLessonFile } from '../lesson-files/upload.js';
import { actorOf } from '../people/answer.js';
import { type MediaStore } from '../storage/media-store.js';
import { sendMedia } from '../videos/send-media.js';
import { storageUnavailable } from '../videos/storage-errors.js';

const ACCESS = 'courses.manage';

const FileParams = z.object({ fileId: z.guid() });
/** A PDF opens in the browser unless this is `true`. The other types are always saved. */
const FileQuery = z.object({ download: z.enum(['true', 'false']).optional() });

/** `fileId` is the file the page was opened with: another one by now is not sent in its place. */
const LearnerFileQuery = FileQuery.extend({ fileId: z.guid().optional() });

const FileToSend = z.object({
  id: z.string(),
  organisationId: z.string(),
  userId: z.string(),
  storageKey: z.string(),
  byteSize: z.number(),
  contentType: LessonFileType,
  fileName: z.string(),
});
type FileToSend = z.infer<typeof FileToSend>;

/** With the roles that counted for this sign-in: an admin role without a code does not. */
const AuthorFile = FileToSend.extend({ roles: z.array(z.string()) });
type AuthorFile = z.infer<typeof AuthorFile>;

export interface LessonFileOptions {
  media?: MediaStore;
  /** The largest file taken, in bytes; see `lessonFileMaxBytes`. */
  lessonFileMaxBytes?: number;
}

interface Context {
  db: () => Database;
  store: () => MediaStore;
}

const sending = {
  statuses: [200, 206, 416],
  sends: LessonFileType.options,
  errors: ['not_found', 'storage_unavailable', 'too_many_requests'] as ErrorCode[],
};

const noSuchFile = (): ApiError => new ApiError('not_found', 'There is no such file');

/** `check` runs again while a long answer is sent, and throws once the person may not have it. */
function send(
  { store }: Context,
  file: FileToSend,
  check: () => Promise<unknown>,
  [req, res]: [Request, Response],
): Promise<void> {
  const download = FileQuery.parse(req.query).download === 'true';
  const headers = lessonFileHeaders(file, download);
  // It throws itself when the lesson has another file by then.
  const stillThis = async () => {
    await check();
    return file;
  };
  return sendMedia({ store: store(), file, check: stillThis, headers }, req, res);
}

function registerUpload(api: Api, { db, store }: Context, maxBytes: number): void {
  /**
   * Keeps a file to make a lesson of. Name its `fileId` in the content of an item within a day:
   * a file nothing names is removed after that.
   * Send a fresh UUID key per selection. While the file is retained, the same author in the same
   * company can retry with the same key, name and bytes to recover the original file ID.
   * A 409 with upload_in_progress can be retried. For upload_selection_changed, choose again.
   * Without a key each request creates a new file.
   */
  api.route({
    method: 'post',
    path: '/lesson-files',
    access: ACCESS,
    query: UploadLessonFileQuery,
    rawBody: 'application/octet-stream',
    response: LessonFile,
    status: 201,
    errors: [
      'validation_failed',
      'payload_too_large',
      'unsupported_file',
      'company_storage_limit',
      'conflict',
      'storage_unavailable',
    ],
    handler: ({ principal, requestId, query, raw, log }) => {
      const actor = actorOf(principal, requestId);
      const upload = { db: db(), store: store(), actor, maxBytes, log };
      return uploadLessonFile(upload, query.fileName, raw, query.key);
    },
  });
}

async function ownFile(
  db: Database,
  { organisationId, userId, fileId }: { organisationId: string; userId: string; fileId: string },
): Promise<FileToSend> {
  const [file] = (await lessonFilesById(db, organisationId, [fileId])).values();
  if (!file) {
    throw noSuchFile();
  }
  return { ...file, organisationId, userId, contentType: LessonFileType.parse(file.contentType) };
}

/** For a long answer: which of the roles it began with the person still has. */
async function requireAuthor(
  db: Database,
  { organisationId, userId, roles }: AuthorFile,
): Promise<void> {
  const person = await findPerson(db, { organisationId, units: 'all' }, userId);
  const stored = person?.status === 'active' ? person.roles.map(({ role }) => role) : [];
  if (!permissionsOf(roles.filter((role) => stored.some((one) => one === role))).includes(ACCESS)) {
    throw noSuchFile();
  }
}

function registerAuthorFile(api: Api, context: Context): void {
  const { db, store } = context;
  /** An uploaded file, for the people who make courses to look at. */
  api.route({
    ...sending,
    method: 'get',
    path: '/lesson-files/:fileId/file',
    access: ACCESS,
    params: FileParams,
    query: FileQuery,
    response: AuthorFile,
    handler: async ({ principal, params }) => {
      store();
      const { organisationId, id: userId, roles } = principal;
      return { ...(await ownFile(db(), { organisationId, userId, ...params })), roles };
    },
    send: (file, req, res) => {
      const { organisationId, userId } = file;
      const check = async () => {
        await requireOpenCompany(db(), organisationId);
        await requireAuthor(db(), file);
        await ownFile(db(), { organisationId, userId, ...FileParams.parse(req.params) });
      };
      return send(context, file, check, [req, res]);
    },
  });
}

async function learnersFile(db: Database, asked: LessonFileRequest): Promise<FileToSend> {
  const { organisationId, userId, fileId } = asked;
  const file = await lessonFileFor(db, asked);
  // One answer for every reason, so it tells nobody which courses or lessons there are.
  if (!file) {
    throw noSuchFile();
  }
  if (fileId !== undefined && file.id !== fileId.toLowerCase()) {
    throw new ApiError('conflict', 'This lesson has another file now. Load it again.');
  }
  return { ...file, organisationId, userId, contentType: LessonFileType.parse(file.contentType) };
}

function registerLearnerFile(api: Api, context: Context): void {
  const { db, store } = context;
  /**
   * The file of a lesson I may open right now. It is no launch: no attempt starts, and the lesson
   * is not done by it. With `fileId` it is that one of several files, and it answers `conflict`
   * when the lesson does not have it any more, so the page can load the lesson again.
   */
  api.route({
    ...sending,
    method: 'get',
    path: '/me/courses/:courseId/items/:itemId/file',
    access: 'signed-in',
    errors: [...sending.errors, 'conflict'],
    params: ItemParams,
    query: LearnerFileQuery,
    response: FileToSend,
    handler: ({ principal, params, query }) => {
      store();
      const { organisationId, id: userId } = principal;
      return learnersFile(db(), { organisationId, userId, ...params, fileId: query.fileId });
    },
    send: (file, req, res) => {
      const { organisationId, userId } = file;
      const asked = { organisationId, userId, ...ItemParams.parse(req.params), fileId: file.id };
      return send(context, file, () => learnersFile(db(), asked), [req, res]);
    },
  });
}

/** PDFs, Word files and slide decks as lessons. Without a store they answer `storage_unavailable`. */
export function registerLessonFileRoutes(
  api: Api,
  db: () => Database,
  { media, lessonFileMaxBytes: maxBytes = lessonFileMaxBytes() }: LessonFileOptions,
): void {
  const store = () => {
    if (!media) {
      throw storageUnavailable();
    }
    return media;
  };
  registerUpload(api, { db, store }, maxBytes);
  registerAuthorFile(api, { db, store });
  registerLearnerFile(api, { db, store });
}
