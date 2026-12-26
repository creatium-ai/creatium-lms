import { CMI5_MANIFEST } from '../cmi5/course-structure.js';
import { SCORM_MANIFEST } from '../scorm/package/manifest.js';

export const MANIFEST_NAMES = { scorm: SCORM_MANIFEST.name, cmi5: CMI5_MANIFEST.name } as const;
