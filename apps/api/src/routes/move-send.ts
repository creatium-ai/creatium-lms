import {
  MoveFileBody,
  MoveFiles,
  MoveFilesBody,
  MoveRows,
  MoveRowsBody,
  MoveSize,
  MoveSizeBody,
} from '@open-lms/contracts';
import {
  NoSuchPlace,
  faultOf,
  movedTableNames,
  sendMovedFile,
  sendMovedFiles,
  sendMovedPage,
  sizeOfMove,
  type Database,
  type MovedFile,
} from '@open-lms/db';
import { type Request, type Response } from 'express';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { hashOf } from '../invites/link.js';
import {
  fromNewLms,
  keyOf,
  limitTries,
  noMove,
  sentOr,
  type SlowDown,
} from '../move/from-new-lms.js';
import { placeOfMark } from '../move/storage-mark.js';
import { type MediaStore } from '../storage/media-store.js';
import { sendMedia } from '../videos/send-media.js';
import { fromStorage, storageUnavailable } from '../videos/storage-errors.js';

/** A company can have many thousand small files, each asked for by itself. */
const MOST_REQUESTS = 20_000;
/** A file is only kept by the new LMS, never opened here, whatever it says it is. */
const BYTES = 'application/octet-stream';

const errors = [...fromNewLms.errors, 'validation_failed', 'conflict'] as const;

const MovedFileShape = MoveFiles.shape.files.element;

const wrongPlace = () => new ApiError('validation_failed', 'There is no such page to read');

/** Postgres refuses a place that is not one, such as a word where an id belongs: class 22. */
async function atPlace<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (err) {
    const wrong = err instanceof NoSuchPlace || faultOf(err).code?.startsWith('22');
    throw wrong ? wrongPlace() : err;
  }
}

/** Two LMSs with one storage have each file at the same place, so one would delete the other's. */
async function seesMark(mark?: string, media?: MediaStore): Promise<boolean> {
  if (!mark || !media) {
    return false;
  }
  return (await fromStorage(() => media.sizeOf(placeOfMark(mark)))) !== undefined;
}

function registerSize(api: Api, db: () => Database, slowDown: SlowDown, media?: MediaStore): void {
  api.route({
    ...fromNewLms,
    path: '/move/size',
    body: MoveSizeBody,
    response: MoveSize,
    errors: [...fromNewLms.errors, 'storage_unavailable'],
    handler: async ({ body, clientAddress }) => {
      slowDown(clientAddress);
      const size = await sizeOfMove(db(), keyOf(body));
      if (!size) {
        throw noMove();
      }
      return { ...size, sameStorage: await seesMark(body.mark, media) };
    },
  });
}

function registerRows(api: Api, db: () => Database, slowDown: SlowDown): void {
  api.route({
    ...fromNewLms,
    path: '/move/rows',
    body: MoveRowsBody,
    response: MoveRows,
    errors,
    handler: async ({ body, clientAddress }) => {
      slowDown(clientAddress);
      const { table, after } = body;
      if (!movedTableNames().includes(table)) {
        throw wrongPlace();
      }
      return sentOr(await atPlace(() => sendMovedPage(db(), keyOf(body), { table, after })));
    },
  });
}

async function fileOf(db: Database, body: MoveFileBody): Promise<MovedFile> {
  const name = { path: '', ...body.file };
  const found = sentOr(await sendMovedFile(db, keyOf(body), name));
  if (!found) {
    throw new ApiError('not_found', 'The old LMS has no such file');
  }
  return found;
}

function registerFiles(api: Api, db: () => Database, slowDown: SlowDown): void {
  api.route({
    ...fromNewLms,
    path: '/move/files',
    body: MoveFilesBody,
    response: MoveFiles,
    errors,
    handler: async ({ body, clientAddress }) => {
      slowDown(clientAddress);
      return sentOr(await sendMovedFiles(db(), keyOf(body), body.after));
    },
  });
}

/** Trying again helps when storage does not answer, but not when it says that the file is gone. */
async function requireStored(media: MediaStore, { key, size }: MovedFile): Promise<void> {
  if ((await fromStorage(() => media.sizeOf(key))) !== size) {
    throw new ApiError('file_missing', 'The storage of the old LMS does not have this file');
  }
}

/** Sends one file, or the rest of it, for as long as the move goes on and the company is paused. */
function registerFile(api: Api, db: () => Database, slowDown: SlowDown, media?: MediaStore): void {
  const send = async (file: MovedFile, req: Request, res: Response): Promise<void> => {
    if (!media) {
      throw storageUnavailable();
    }
    if (file.size === 0) {
      res.status(200).type(BYTES).set('Cache-Control', 'no-store').end();
      return;
    }
    await requireStored(media, file);
    const check = async () => {
      const { key: storageKey } = await fileOf(db(), req.body as MoveFileBody);
      return { storageKey };
    };
    const stored = {
      userId: `move ${hashOf((req.body as MoveFileBody).key)}`,
      storageKey: file.key,
      byteSize: file.size,
      contentType: BYTES,
    };
    await sendMedia({ store: media, file: stored, check }, req, res);
  };
  api.route({
    ...fromNewLms,
    path: '/move/file',
    body: MoveFileBody,
    response: MovedFileShape,
    statuses: [200, 206, 416],
    sends: [BYTES],
    errors: [...errors, 'storage_unavailable', 'file_missing'],
    handler: ({ body, clientAddress }) => {
      slowDown(clientAddress);
      return fileOf(db(), body);
    },
    send,
  });
}

/** Rows and files of the company that a key belongs to. No request can name another company. */
export function registerMoveSendRoutes(api: Api, db: () => Database, media?: MediaStore): void {
  const slowDown = limitTries(MOST_REQUESTS);
  registerSize(api, db, slowDown, media);
  registerRows(api, db, slowDown);
  registerFiles(api, db, slowDown);
  registerFile(api, db, slowDown, media);
}
