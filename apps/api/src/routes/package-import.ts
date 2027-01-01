import { randomUUID } from 'node:crypto';
import { type ZodType } from 'zod';
import { type CourseModules } from '@open-lms/contracts';
import {
  checkCompanyStorage,
  type AuditActor,
  type Database,
  expectFiles,
  type LessonsRefusal,
  renewExpectedFiles,
} from '@open-lms/db';
import { ApiError, reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type RawBody } from '../http/raw-body.js';
import { companiesSignUp } from '../my-lms/settings.js';
import { collisionKey } from '../scorm/package/entry-name.js';
import {
  type FoundPackage,
  type ImportedPackage,
  importPackage,
  type Launchable,
  type PackageManifest,
  packagePrefix,
} from '../scorm/package/import.js';
import { DEFAULT_LIMITS } from '../scorm/package/limits.js';
import { PackageRefused } from '../scorm/package/problems.js';
import { MAX_UPLOADS_OF_ONE, receiveUpload, type UploadRules } from '../scorm/package/receive.js';
import { type StoredFile } from '../scorm/package/store-files.js';
import { type ObjectStore } from '../storage/object-store.js';
import { tookTooLong } from '../storage/storage-errors.js';
import { keepPackage } from './keep-package.js';
import { type AskedPlace, type Place, refusedPlace } from './package-place.js';

/** What the record of every package holds, of whichever kind. */
export interface StoredPackage extends AskedPlace {
  id: string;
  totalBytes: number;
  storagePrefix: string;
  files: { path: string; pathKey: string; size: number; contentType: string }[];
}

export interface PackageRow {
  id: string;
  itemId: string | null;
  version: number;
  fileCount: number;
}

/** What an upload became. `itemIds` is there when it holds several lessons, one for each. */
export interface Taken<R> {
  package: R;
  itemIds?: string[];
}

type Added<R> = ({ status: 'added' } & Taken<R>) | { status: LessonsRefusal };

/** The answer to an upload into a course made of modules. */
export interface UploadedItem<S> {
  itemId: string;
  itemIds?: string[];
  package: S;
  course: CourseModules;
}

/** One kind of package a course can be given. */
export interface PackageUpload<L extends Launchable, R extends PackageRow, S> {
  kind: 'scorm' | 'cmi5';
  /** What people call the kind. */
  label: string;
  manifest: PackageManifest<L>;
  /** Refuses a package that cannot go there, before any of it is stored. */
  check?: (found: FoundPackage<L>, place: Place) => void;
  add: (db: Database, actor: AuditActor, stored: StoredPackage, launch: L) => Promise<Added<R>>;
  shape: ZodType<S, S>;
  itemShape: ZodType<UploadedItem<S>, UploadedItem<S>>;
  toShape: (row: R) => NoInfer<S>;
}

interface Target extends AskedPlace {
  store: ObjectStore;
  actor: AuditActor;
  log: Log;
}

/** The rule that is broken, and the library when one is missing: whoever sent the file can find it. */
const placeOf = ({ code, path }: PackageRefused['problems'][number]): string =>
  code === 'h5p_library_missing' && path ? `${code}/${path}` : code;

export const refusal = ({ code, problems }: PackageRefused): ApiError =>
  new ApiError(
    code === 'too_large' ? 'payload_too_large' : 'package_refused',
    problems[0].message,
    problems.map((problem) => ({ path: placeOf(problem), message: problem.message })),
  );

const leftover =
  (kind: string, { log, courseId }: Target, packageId: string) =>
  (err: unknown): void =>
    log({
      level: 'error',
      msg: `${kind} files left behind`,
      courseId,
      packageId,
      error: reasonOf(err),
    });

/** The files of a package as its record lists them. */
export const listedFiles = (files: readonly StoredFile[]): StoredPackage['files'] =>
  files.map(({ name, size, contentType }) => ({
    path: name,
    pathKey: collisionKey(name),
    size,
    contentType,
  }));

/** Where companies sign themselves up, no single one may take every place there is. */
export const uploadRules = (owner: string): UploadRules => ({
  maxBytes: DEFAULT_LIMITS.maxUploadBytes,
  owner,
  ...(companiesSignUp(process.env) ? { mostOfOwner: MAX_UPLOADS_OF_ONE } : {}),
});

async function renewPackage(db: Database, organisationId: string, prefix: string): Promise<void> {
  if (!(await renewExpectedFiles(db, organisationId, prefix))) {
    throw tookTooLong();
  }
}

/** The shared storage reservation for a package, before any course or library row is written. */
export interface PackageDestination {
  organisationId: string;
  store: ObjectStore;
  prefix: string;
  onLeftover: (err: unknown) => void;
}

interface PackageSource<L extends Launchable> {
  manifest: PackageManifest<L>;
  check?: (found: FoundPackage<L>) => void;
}

export async function unpackPackage<L extends Launchable>(
  db: Database,
  { organisationId, store, prefix, onLeftover }: PackageDestination,
  { manifest, check }: PackageSource<L>,
  body: RawBody,
): Promise<ImportedPackage<L>> {
  const roomFor = (bytes: number) => checkCompanyStorage(db, organisationId, bytes);
  await roomFor(body.length ?? 1);
  const received = await receiveUpload(body, uploadRules(organisationId));
  return importPackage({
    zipPath: received.path,
    manifest,
    beforeStore: async (found) => {
      check?.(found);
      await roomFor(found.totalBytes);
      await expectFiles(db, organisationId, [prefix]);
    },
    renew: () => renewPackage(db, organisationId, prefix),
    store,
    prefix,
    onLeftover,
  }).finally(() => received.discard());
}

/** Unpacks an upload and puts it in its place. Files no record points to are removed. */
async function addPackage<L extends Launchable, R extends PackageRow, S>(
  upload: PackageUpload<L, R, S>,
  db: Database,
  into: Target,
  body: RawBody,
): Promise<Taken<R>> {
  const { actor, courseId, deletionSeen, packageSeen, revisionSeen, store, target } = into;
  const id = randomUUID();
  const { organisationId } = actor;
  const prefix = packagePrefix(upload.kind, organisationId, courseId, id);
  const onLeftover = leftover(upload.kind, into, id);
  const imported = await unpackPackage(
    db,
    { store, organisationId, prefix, onLeftover },
    { manifest: upload.manifest, check: (found) => upload.check?.(found, into) },
    body,
  );
  return keepPackage(db, { store, organisationId, prefix, onLeftover }, async (tx) => {
    const stored: StoredPackage = {
      id,
      courseId,
      deletionSeen,
      packageSeen,
      revisionSeen,
      target,
      storagePrefix: prefix,
      totalBytes: imported.totalBytes,
      files: listedFiles(imported.files),
    };
    const result = await upload.add(tx, actor, stored, imported.launch);
    if (result.status !== 'added') {
      throw refusedPlace(result.status);
    }
    return result;
  });
}

/** Adds the package, puts it in the log, and turns a refusal into an answer. */
export async function takeIn<L extends Launchable, R extends PackageRow, S>(
  upload: PackageUpload<L, R, S>,
  db: Database,
  target: Target,
  body: RawBody,
): Promise<Taken<R>> {
  const { log, courseId } = target;
  try {
    const taken = await addPackage(upload, db, target, body);
    const { id: packageId, itemId, version, fileCount } = taken.package;
    const msg = `${upload.kind} package added`;
    const item = itemId === null ? {} : { itemId };
    const lessons = taken.itemIds ? { lessons: taken.itemIds.length } : {};
    log({ level: 'info', msg, courseId, ...item, ...lessons, packageId, version, fileCount });
    return taken;
  } catch (err) {
    throw told(upload.kind, target, err);
  }
}

function told(kind: string, { log, courseId }: Target, err: unknown): unknown {
  if (!(err instanceof PackageRefused)) {
    return err;
  }
  log({ level: 'info', msg: `${kind} package refused`, courseId, code: err.code });
  return refusal(err);
}
