import { vi } from 'vitest';
import { onDisk } from '../../scorm/package/__tests__/packages.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { listZip, type ZipListing } from '../../scorm/package/zip.js';
import { Files } from '../files.js';
import { type CourseFile } from '../format.js';
import { HEADER } from '../version.js';
import { COURSE_FILE_LIMITS } from '../limits.js';

export const LESSONS = 40;

export type Content = NonNullable<CourseFile['modules']>[number]['lessons'][number]['content'];
const about = { title: 'All', description: null, objectives: [], category: null, cover: null };
/** A course whose lessons are all the same, or one of each given. */
export const courseOf = (...contents: readonly Content[]): CourseFile => ({
  ...{ ...HEADER, ...about, inOrder: false, content: null },
  modules: [
    {
      title: 'All',
      lessons: (contents.length > 1 ? contents : Array<Content>(LESSONS).fill(contents[0])).map(
        (content) => ({ title: 'One', description: null, content }),
      ),
    },
  ],
});
/** A course file with one package, or `count` alike. `more`: files that are only in its list. */
export async function filesOf(
  name: string,
  manifest: string,
  { more = [], count = 1 }: { more?: ZipListing['files']; count?: number } = {},
) {
  const entries = Array.from({ length: count }, (_, at) => [
    { name: `packages/${at + 1}/${name}`, data: manifest, method: 0 },
    { name: `packages/${at + 1}/index.html`, data: 'x' },
  ]);
  const listed = await listZip(await onDisk(buildZip(entries.flat())), COURSE_FILE_LIMITS);
  const listing = { ...listed, files: [...listed.files, ...more] };
  return { open: vi.spyOn(listing, 'open'), files: new Files(listing) };
}
