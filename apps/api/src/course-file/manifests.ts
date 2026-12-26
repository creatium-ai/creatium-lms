import { CMI5_MANIFEST } from '../cmi5/course-structure.js';
import { SCORM_MANIFEST } from '../scorm/package/manifest.js';

export const MANIFEST_NAMES = { scorm: SCORM_MANIFEST.name, cmi5: CMI5_MANIFEST.name } as const;

const sum = (all: readonly number[]): number => all.reduce((total, one) => total + one, 0);

/**
 * The bytes of the JSON of a value, without making it. The structure of a cmi5 course names a block
 * in each block around it, so its JSON can be many times larger than its manifest.
 */
export function jsonBytes(value: unknown, known = new Map<object, number>()): number {
  if (typeof value !== 'object' || value === null) {
    return Buffer.byteLength(JSON.stringify(value));
  }
  const before = known.get(value);
  if (before !== undefined) {
    return before;
  }
  const parts = Array.isArray(value)
    ? value.map((one) => jsonBytes(one, known))
    : Object.entries(value)
        .filter(([, one]) => one !== undefined)
        .map(([name, one]) => jsonBytes(name) + 1 + jsonBytes(one, known));
  const commas = Math.max(parts.length - 1, 0);
  const bytes = 2 + commas + sum(parts);
  known.set(value, bytes);
  return bytes;
}
