import { randomUUID } from 'node:crypto';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { holdCompanyStorage } from '../company-storage.js';
import { addPackageFiles, type PackageFileRow } from '../courses/package-files.js';
import { itemTitle } from '../courses/modules/packages.js';
import { cmi5Packages, libraryItems, MAX_MODULE_ITEMS, scormPackages } from '../schema.js';
import type { Database } from '../sign-in.js';

interface SharedUpload {
  title: string;
  storagePrefix: string;
  files: readonly PackageFileRow[];
}

type ScormEntry = Pick<
  typeof scormPackages.$inferInsert,
  'title' | 'scormVersion' | 'launchHref' | 'settings' | 'warnings'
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

/** Input is prepared by the package importer, which must retain its upload reservation until commit. */
export async function storeLibraryPackage(db: Database, actor: AuditActor, upload: LibraryUpload) {
  if (!upload.files.length || !upload.entries.length || upload.entries.length > MAX_MODULE_ITEMS) {
    throw new Error('The library package does not contain a supported set of lessons');
  }
  return db.transaction(async (tx) => {
    const [item] = await tx
      .insert(libraryItems)
      .values({
        kind: upload.kind,
        organisationId: actor.organisationId,
        title: itemTitle(upload.title, upload.kind),
        completionRule: 'content_reports',
        addedBy: actor.type === 'scim_token' ? null : actor.id,
      })
      .returning();
    await writeEntries(tx, actor, item.id, upload);
    await recordAudit(tx, actor, {
      action: 'library_item.created',
      targetId: item.id,
      details: {},
    });
    return item;
  });
}
