import { randomUUID } from 'node:crypto';
import {
  LibraryPackageParams,
  LibraryPackageUploadQuery,
  UploadedLibraryPackage,
  type LibraryPackageKind,
} from '@open-lms/contracts';
import {
  CompanyLimitError,
  findLibraryPackageUpload,
  libraryPackageUploadId,
  storeLibraryPackage,
  type AuditActor,
  type Database,
  type LibraryItemRow,
} from '@open-lms/db';
import { ApiError, reasonOf } from '../errors.js';
import type { RawBody } from '../http/raw-body.js';
import type { Log } from '../http/request-context.js';
import type { Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { contentOff } from '../scorm/off.js';
import { packagePrefix } from '../scorm/package/import.js';
import { PackageRefused } from '../scorm/package/problems.js';
import type { ObjectStore } from '../storage/object-store.js';
import { iso, isoOrNull } from './course-shapes.js';
import { keepPackage } from './keep-package.js';
import { unpackLibraryPackage } from './library-package-formats.js';
import { refusal, type PackageDestination } from './package-import.js';

interface Requested {
  kind: LibraryPackageKind;
  key: string;
  actor: AuditActor;
  log: Log;
  /** Whether this server plays H5P content. */
  playsH5p?: boolean;
}

/** Throw across keepPackage so the losing upload's reservation and files are cleaned up. */
class ReplayedUpload extends Error {
  constructor(readonly row: LibraryItemRow) {
    super('The library upload already exists');
  }
}

function kindChanged(): ApiError {
  return new ApiError('conflict', 'This upload key already belongs to a different package kind');
}

function responseOf(row: LibraryItemRow, kind: LibraryPackageKind): UploadedLibraryPackage {
  if (row.kind !== kind) {
    throw kindChanged();
  }
  return {
    id: row.id,
    kind,
    title: row.title,
    createdAt: iso(row.createdAt),
    archivedAt: isoOrNull(row.archivedAt),
  };
}

function destination(store: ObjectStore, { actor, key, kind, log }: Requested): PackageDestination {
  const { organisationId } = actor;
  const holder = libraryPackageUploadId(actor, key);
  const packageId = randomUUID();
  const prefix = packagePrefix(kind, organisationId, holder, packageId);
  return {
    store,
    organisationId,
    prefix,
    onLeftover: (err) =>
      log({
        level: 'error',
        msg: 'library package files left behind',
        packageId,
        kind,
        error: reasonOf(err),
      }),
  };
}

async function storeOnce(db: Database, wanted: Requested, into: PackageDestination, raw: RawBody) {
  const { actor, key } = wanted;
  const upload = await unpackLibraryPackage(db, into, wanted, raw);
  return keepPackage(db, into, async (tx) => {
    const result = await storeLibraryPackage(tx, actor, upload, key);
    if (result.kind === 'replayed') {
      throw new ReplayedUpload(result.item);
    }
    if (result.kind === 'conflict') {
      throw kindChanged();
    }
    return result.item;
  });
}

async function takeLibraryPackage(
  db: Database,
  store: ObjectStore,
  asked: Requested,
  raw: RawBody,
): Promise<UploadedLibraryPackage> {
  const { actor, key, kind } = asked;
  const read = () => findLibraryPackageUpload(db, actor, key);
  const existing = await read();
  if (existing) {
    return responseOf(existing, kind);
  }
  try {
    const item = await storeOnce(db, asked, destination(store, asked), raw);
    return responseOf(item, kind);
  } catch (err) {
    if (err instanceof ReplayedUpload) {
      return responseOf(err.row, kind);
    }
    if (err instanceof CompanyLimitError) {
      const winner = await read();
      if (winner) {
        return responseOf(winner, kind);
      }
    }
    throw err instanceof PackageRefused ? refusal(err) : err;
  }
}

/** Takes a package into the library, before any course has it. */
export function registerLibraryPackageUploadRoute(
  api: Api,
  db: () => Database,
  store?: ObjectStore,
  playsH5p = false,
) {
  api.route({
    method: 'post',
    path: '/library-items/packages/:kind',
    access: 'courses.manage',
    rawBody: 'application/zip',
    params: LibraryPackageParams,
    query: LibraryPackageUploadQuery,
    response: UploadedLibraryPackage,
    status: 201,
    errors: [
      'content_unavailable',
      'payload_too_large',
      'package_refused',
      'company_storage_limit',
      'too_many_requests',
      'conflict',
      'storage_unavailable',
    ],
    handler: ({ principal, requestId, params: { kind }, query: { key }, raw, log }) => {
      if (!store) {
        throw contentOff(kind === 'scorm' ? 'SCORM' : kind);
      }
      const actor = actorOf(principal, requestId);
      return takeLibraryPackage(db(), store, { actor, kind, key, log, playsH5p }, raw);
    },
  });
}
