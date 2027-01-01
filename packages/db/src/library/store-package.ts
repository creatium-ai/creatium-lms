import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { holdCompanyStorage } from '../company-storage.js';
import { addPackageFiles, type PackageFileRow } from '../courses/package-files.js';
import { itemTitle } from '../courses/modules/packages.js';
import { ruleOfPackage } from '../courses/scorm/rule.js';
import { idOfTry } from '../made-by-try.js';
import { cmi5Packages, libraryItems, MAX_MODULE_ITEMS, scormPackages } from '../schema.js';
import type { Database } from '../sign-in.js';
import type { LibraryItemRow } from './types.js';

interface SharedUpload {
  title: string;
  storagePrefix: string;
  files: readonly PackageFileRow[];
}

type ScormEntry = Pick<
  typeof scormPackages.$inferInsert,
  'title' | 'scormVersion' | 'launchHref' | 'settings' | 'lessonOrder' | 'warnings'
>;
type Cmi5Entry = Pick<typeof cmi5Packages.$inferInsert, 'title' | 'structure' | 'warnings'>;
export type LibraryUpload = SharedUpload &
  (
    | { kind: 'scorm'; entries: readonly ScormEntry[] }
    | { kind: 'cmi5'; entries: readonly Cmi5Entry[] }
  );

async function writeEntries(
  tx: Transaction,
  actor: AuditActor,
  libraryItemId: string,
  upload: LibraryUpload,
) {
  const { kind, files, storagePrefix } = upload;
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  await holdCompanyStorage(tx, actor.organisationId, totalBytes);
  for (const [position, entry] of upload.entries.entries()) {
    const id = randomUUID();
    const metadata = {
      id,
      libraryItemId,
      libraryKind: kind,
      version: position + 1,
      organisationId: actor.organisationId,
      storagePrefix,
      fileCount: files.length,
      totalBytes,
      uploadedBy: actor.type === 'scim_token' ? null : actor.id,
    };
    if (kind === 'scorm' && 'launchHref' in entry) {
      await tx.insert(scormPackages).values({ ...entry, ...metadata });
    } else if (kind === 'cmi5' && 'structure' in entry) {
      await tx.insert(cmi5Packages).values({ ...entry, ...metadata });
    } else {
      throw new Error('The package entry does not match the package standard');
    }
    await addPackageFiles(tx, kind, id, files);
  }
}

type LibraryPackageStoreResult =
  { kind: 'stored' | 'replayed'; item: LibraryItemRow } | { kind: 'conflict' };

export const libraryPackageUploadId = (actor: AuditActor, key: string) =>
  idOfTry(actor.type === 'scim_token' ? 'library-package-scim' : 'library-package', actor, key);

const addedBy = (actor: AuditActor) => (actor.type === 'scim_token' ? null : actor.id);

async function readUpload(db: Database | Transaction, actor: AuditActor, id: string) {
  const owner = addedBy(actor);
  const [item] = await db
    .select()
    .from(libraryItems)
    .where(
      and(
        eq(libraryItems.id, id),
        eq(libraryItems.organisationId, actor.organisationId),
        owner === null ? isNull(libraryItems.addedBy) : eq(libraryItems.addedBy, owner),
        inArray(libraryItems.kind, ['scorm', 'cmi5']),
      ),
    );
  return item;
}

/** Finds the committed result before a retry reserves storage or uploads another copy. */
export async function findLibraryPackageUpload(db: Database, actor: AuditActor, key: string) {
  return readUpload(db, actor, libraryPackageUploadId(actor, key));
}

const ruleOf = ({ entries: [first] }: LibraryUpload) =>
  ruleOfPackage('scormVersion' in first ? first.scormVersion : undefined);

async function insertUpload(tx: Transaction, actor: AuditActor, upload: LibraryUpload, id: string) {
  const [item] = await tx
    .insert(libraryItems)
    .values({
      id,
      kind: upload.kind,
      organisationId: actor.organisationId,
      title: itemTitle(upload.title, upload.kind),
      completionRule: ruleOf(upload),
      addedBy: addedBy(actor),
    })
    // A concurrent retry can meet either composite unique index before the primary key.
    .onConflictDoNothing()
    .returning();
  if (!item) {
    return undefined;
  }
  await writeEntries(tx, actor, item.id, upload);
  await recordAudit(tx, actor, {
    action: 'library_item.created',
    targetId: item.id,
    details: {},
  });
  return item;
}

/** The importer retains the upload reservation until commit. A key replays the first same-kind upload. */
export function storeLibraryPackage(
  db: Database | Transaction,
  actor: AuditActor,
  upload: LibraryUpload,
): Promise<LibraryItemRow>;
export function storeLibraryPackage(
  db: Database | Transaction,
  actor: AuditActor,
  upload: LibraryUpload,
  key: string,
): Promise<LibraryPackageStoreResult>;
export async function storeLibraryPackage(
  db: Database | Transaction,
  actor: AuditActor,
  upload: LibraryUpload,
  key?: string,
): Promise<LibraryItemRow | LibraryPackageStoreResult> {
  if (!upload.files.length || !upload.entries.length || upload.entries.length > MAX_MODULE_ITEMS) {
    throw new Error('The library package does not contain a supported set of lessons');
  }
  return db.transaction(async (tx) => {
    const id = key === undefined ? randomUUID() : libraryPackageUploadId(actor, key);
    const item = await insertUpload(tx, actor, upload, id);
    if (key === undefined) {
      if (!item) {
        throw new Error('Could not assign a new library item ID');
      }
      return item;
    }
    if (item) {
      return { kind: 'stored', item };
    }
    const stored = await readUpload(tx, actor, id);
    return stored?.kind === upload.kind ? { kind: 'replayed', item: stored } : { kind: 'conflict' };
  });
}
