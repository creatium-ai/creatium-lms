import { vi } from 'vitest';
import { onDisk } from '../../scorm/package/__tests__/packages.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { listZip, type ZipListing } from '../../scorm/package/zip.js';
import { Files } from '../files.js';
import { type CourseFile, HEADER } from '../format.js';
import { COURSE_FILE_LIMITS } from '../limits.js';

export const LESSONS = 40;

export type Content = NonNullable<CourseFile['modules']>[number]['lessons'][number]['content'];
const about = { title: 'All', description: null, objectives: [], category: null, cover: null };
/** A course whose lessons all play from one package. */
export const courseOf = (content: Content): CourseFile => ({
  ...{ ...HEADER, ...about, inOrder: false, content: null },
  modules: [
    {
      title: 'All',
      lessons: Array.from({ length: LESSONS }, () => ({
        title: 'One',
        description: null,
        content,
      })),
    },
  ],
});
/** A course file with one package. `more`: files that are only in its list. */
export async function filesOf(name: string, manifest: string, more: ZipListing['files'] = []) {
  const entries = [
    { name: `packages/1/${name}`, data: manifest, method: 0 },
    { name: 'packages/1/index.html', data: 'x' },
  ];
  const listed = await listZip(await onDisk(buildZip(entries)), COURSE_FILE_LIMITS);
  const listing = { ...listed, files: [...listed.files, ...more] };
  return { open: vi.spyOn(listing, 'open'), files: new Files(listing) };
}
