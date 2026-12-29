import { expect, it } from 'vitest';
import { limits, onDisk } from '../../scorm/package/__tests__/packages.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { listZip } from '../../scorm/package/zip.js';
import { hasMoreFolders } from '../folders.js';

const NESTED = Array.from({ length: 40 }, (_, at) => `packages/1/A${at % 4}/b${at}/c/d/e.txt`);
/** `packages`, `packages/1`, four, forty, and two in each of these. */
const FOLDERS = 2 + 4 + 3 * 40;

it('counts folders as an import does, however they are written', async () => {
  const names = [...NESTED, 'packages/1/a0/other.txt', 'course.json'];
  const zip = await onDisk(buildZip(names.map((name) => ({ name, data: 'x' }))));
  await expect(listZip(zip, limits({ maxFiles: FOLDERS }))).resolves.toBeDefined();
  expect(hasMoreFolders(names, FOLDERS)).toBe(false);
  await expect(listZip(zip, limits({ maxFiles: FOLDERS - 1 }))).rejects.toThrow('more folders');
  expect(hasMoreFolders(names, FOLDERS - 1)).toBe(true);
});
