import { expect, it } from 'vitest';
import { onDisk } from '../../scorm/package/__tests__/packages.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { listZip } from '../../scorm/package/zip.js';
import { readCourse } from '../check-course.js';
import { Files } from '../files.js';
import { COURSE_FILE_LIMITS } from '../limits.js';
import { courseOf } from './one-package.js';

const LINK = { kind: 'link', url: 'https://example.org/a', completionRule: 'on_open' } as const;
const fileOf = async (title: string) => {
  const zip = buildZip([
    { name: 'course.json', data: JSON.stringify({ ...courseOf(LINK), title }) },
  ]);
  return new Files(await listZip(await onDisk(zip), COURSE_FILE_LIMITS));
};

it('refuses a course file with half a character in it, and takes a whole one', async () => {
  await expect(readCourse(await fileOf('bad \ud800 end'))).rejects.toMatchObject({
    code: 'package_refused',
    details: [{ path: 'course.json', message: expect.stringContaining('character') }],
  });
  await expect(readCourse(await fileOf('Ropes 🧗'))).resolves.toMatchObject({ title: 'Ropes 🧗' });
});
