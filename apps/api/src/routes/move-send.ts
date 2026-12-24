import {
  MoveFileBody,
  MoveFiles,
  MoveFilesBody,
  MoveKeyBody,
  MoveRows,
  MoveRowsBody,
  MoveSize,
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
  type NotSent,
} from '@open-lms/db';
import { type Request, type Response } from 'express';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { hashOf } from '../invites/link.js';
import { fromNewLms, limitTries, noMove, type SlowDown } from '../move/from-new-lms.js';
import { type MediaStore } from '../storage/media-store.js';
import { sendMedia } from '../videos/send-media.js';
import { storageUnavailable } from '../videos/storage-errors.js';

/** A company can have many thousand small files, each asked for by itself. */
const MOST_REQUESTS = 20_000;
/** A file is only kept by the new LMS, never opened here, whatever it says it is. */
const BYTES = 'application/octet-stream';

const errors = [...fromNewLms.errors, 'validation_failed', 'conflict'] as const;

/** What was sent, or the words for why nothing was. */
function sentOr<Sent>(sent: Sent | NotSent): Sent {
  if (sent === 'unknown') {
    throw noMove();
  }
  if (sent === 'not_paused') {
    throw new ApiError('conflict', 'Pause the old LMS first, so nothing changes during the copy.');
  }
  return sent as Sent;
}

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

function registerRows(api: Api, db: () => Database, slowDown: SlowDown): void {
  api.route({
    ...fromNewLms,
    path: '/move/size',
    body: MoveKeyBody,
    response: MoveSize,
    handler: async ({ body, clientAddress }) => {
      slowDown(clientAddress);
      const size = await sizeOfMove(db(), hashOf(body.key));
      if (!size) {
        throw noMove();
      }
      return size;
    },
  });
  api.route({
    ...fromNewLms,
    path: '/move/rows',
    body: MoveRowsBody,
    response: MoveRows,
    errors,
    handler: async ({ body, clientAddress }) => {
      slowDown(clientAddress);
      const { key, table, after } = body;
      if (!movedTableNames().includes(table)) {
        throw wrongPlace();
      }
      return sentOr(await atPlace(() => sendMovedPage(db(), hashOf(key), { table, after })));
    },
  });
}

async function fileOf(db: Database, { key, file }: MoveFileBody): Promise<MovedFile> {
  const name = { path: '', ...file };
  const found = sentOr(await sendMovedFile(db, hashOf(key), name));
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
      return sentOr(await sendMovedFiles(db(), hashOf(body.key), body.after));
    },
  });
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
    const check = () => fileOf(db(), req.body as MoveFileBody);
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
    errors: [...errors, 'storage_unavailable'],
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
  registerRows(api, db, slowDown);
  registerFiles(api, db, slowDown);
  registerFile(api, db, slowDown, media);
}
