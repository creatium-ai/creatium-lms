import { type Cmi5PackageRow, type ScormPackageRow } from '@open-lms/db';
import { type ApiError } from '../errors.js';
import { jsonBytes } from '../http/json-bytes.js';
import { MAX_KEPT_BYTES } from './limits.js';

type StoredPackage = ScormPackageRow | Cmi5PackageRow;

/** What the LMS itself says of a package. Every other column comes from its manifest. */
const OURS = [
  'id',
  'kind',
  'organisationId',
  'courseId',
  'itemId',
  'libraryItemId',
  'libraryKind',
  'version',
  'fileCount',
  'totalBytes',
  'storagePrefix',
  'uploadedBy',
  'createdAt',
] as const satisfies readonly (keyof StoredPackage | 'kind')[];
const isOurs = (name: string): boolean => (OURS as readonly string[]).includes(name);

/** What one lesson keeps of the manifest of its package, as JSON: on the way in and out the same. */
export const keptBytes = (row: object): number =>
  jsonBytes(
    Object.fromEntries(
      Object.entries(row).filter(
        ([name, value]) => !isOurs(name) && (name !== 'lessonOrder' || value !== null),
      ),
    ),
  );

/** The room for what the lessons of all packages keep. Each lesson is stored with all of its own. */
export class Room {
  private bytes = 0;

  constructor(private readonly tooLarge: () => ApiError) {}

  /** For each lesson its row. A row that several share is looked at once, and counted each time. */
  take(rows: readonly object[]): void {
    const known = new Map<object, number>();
    for (const row of rows) {
      const bytes = known.get(row) ?? keptBytes(row);
      known.set(row, bytes);
      this.bytes += bytes;
      if (this.bytes > MAX_KEPT_BYTES) {
        throw this.tooLarge();
      }
    }
  }
}
