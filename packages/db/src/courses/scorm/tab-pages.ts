import { and, eq } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { newestPackage } from './launch.js';
import { type ScormPackageRow } from './packages.js';

const { scormPackageFiles } = schema;

/** Content plays in a sandboxed frame, and in one of those no browser shows a PDF. */
const TAB_ONLY = 'application/pdf';

/** The file part of a package href: without parameters or fragment, percent-decoded. */
export function fileOfHref(href: string): string {
  const path = href.split(/[?#]/u, 1)[0];
  const decoded = path.split('/').map((segment) => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  });
  return decoded.join('/').normalize('NFC');
}

/**
 * Which addresses in a content package can only be shown in a tab of their own, by the type their
 * files are sent with. SCORM opens its pages itself, so nothing is said of those.
 */
export async function pagesInTab(
  db: Database,
  { id, scormVersion }: Pick<ScormPackageRow, 'id' | 'scormVersion'>,
): Promise<(href: string) => boolean> {
  if (scormVersion !== 'ims') {
    return () => false;
  }
  const { packageId, pathKey, contentType } = scormPackageFiles;
  const files = await db
    .select({ pathKey })
    .from(scormPackageFiles)
    .where(and(eq(packageId, id), eq(contentType, TAB_ONLY)));
  const keys = new Set(files.map((file) => file.pathKey));
  return (href) => keys.has(fileOfHref(href).toLowerCase());
}

interface Launching {
  kind: string | null;
  completionRule: string | null;
  courseId: string;
  /** Null for a course without modules. */
  itemId: string | null;
}

/**
 * Whether a launch shows nothing yet of a lesson that is done when opened: its first page waits for
 * a press that opens it in a tab. The lesson is then done with the first file that is asked for.
 */
export async function waitsForTab(tx: Transaction, launching: Launching): Promise<boolean> {
  if (launching.kind !== 'scorm' || launching.completionRule !== 'on_open') {
    return false;
  }
  const newest = await newestPackage(tx, launching);
  return (await pagesInTab(tx, newest))(newest.launchHref);
}
