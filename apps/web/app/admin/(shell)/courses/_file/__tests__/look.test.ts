// @vitest-environment node
import { COURSE_FILE_MAX_BYTES } from '@open-lms/contracts';
import { expect, it } from 'vitest';
import { zipFile } from '../../../../../../test/zip';
import { lookAtFile } from '../look';

it('takes the file of a course, whatever else is in it', async () => {
  const file = zipFile(['course.json', 'pages/1.json', 'packages/1/imsmanifest.xml']);
  expect(await lookAtFile(file)).toBeNull();
});

it.each([
  ['a package', ['imsmanifest.xml', 'index.html'], 'package'],
  ['a cmi5 package', ['cmi5.xml'], 'package'],
  ['a course that was unpacked and zipped with its folder', ['course/course.json'], 'folder'],
  ['any other zip', ['notes.txt', 'packages/1/course.json/x'], 'not_course'],
])('refuses %s before it is sent', async (_what, names, problem) => {
  expect(await lookAtFile(zipFile(names))).toBe(problem);
});

it('refuses what is empty, too large, no zip or cannot be read', async () => {
  expect(await lookAtFile(new File([], 'a.zip'))).toBe('empty');
  const large = Object.defineProperty(zipFile(['course.json']), 'size', {
    value: COURSE_FILE_MAX_BYTES + 1,
  });
  expect(await lookAtFile(large)).toBe('too_big');
  expect(await lookAtFile(new File(['words'], 'a.zip'))).toBe('not_zip');
  const gone = Object.assign(zipFile(['course.json']), {
    slice: () => {
      throw new Error('gone');
    },
  });
  expect(await lookAtFile(gone)).toBe('unreadable');
});
