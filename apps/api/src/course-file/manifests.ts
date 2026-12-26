import { CMI5_MANIFEST } from '../cmi5/course-structure.js';
import { SCORM_MANIFEST } from '../scorm/package/manifest.js';

export const MANIFEST_NAMES = { scorm: SCORM_MANIFEST.name, cmi5: CMI5_MANIFEST.name } as const;

interface Manifest {
  kind: keyof typeof MANIFEST_NAMES;
  bytes: number;
  /** How many lessons play its package. */
  lessons: number;
}

/** What a lesson of a SCORM package keeps of the manifest, as it is stored. */
export const settingsBytes = (settings: object): number =>
  Buffer.byteLength(JSON.stringify(settings));

/**
 * What all manifests of a course come to, counted alike on the way out and in. Every lesson of a
 * cmi5 package is stored with all that its manifest says, so there it counts once for each.
 */
export const manifestBytes = (manifests: readonly Manifest[]): number =>
  manifests.reduce(
    (sum, { kind, bytes, lessons }) => sum + bytes * (kind === 'cmi5' ? lessons : 1),
    0,
  );
