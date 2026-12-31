import { z } from 'zod';

export const LibraryPackageKind = z.enum(['scorm', 'cmi5']);
export type LibraryPackageKind = z.infer<typeof LibraryPackageKind>;

export const LibraryPackageParams = z.strictObject({ kind: LibraryPackageKind });

/** A key identifies the first accepted upload of this kind. Use a new key for a new upload. */
export const LibraryPackageUploadQuery = z.strictObject({ key: z.guid().toLowerCase() });

/** A stored package held by the library. No course or launch exists until it is attached. */
export const UploadedLibraryPackage = z.strictObject({
  id: z.guid(),
  kind: LibraryPackageKind,
  title: z.string().min(1),
  createdAt: z.iso.datetime(),
  archivedAt: z.iso.datetime().nullable(),
});
export type UploadedLibraryPackage = z.infer<typeof UploadedLibraryPackage>;
